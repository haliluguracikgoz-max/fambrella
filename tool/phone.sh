#!/usr/bin/env bash
# Our one virtual phone: what it is called, how it starts and how it ends. Everybody reads it from here and nobody
# writes the name or the port anywhere else, so that another phone is one changed line.
#
#   source tool/phone.sh         PHONE_AVD, PHONE_PORT, PHONE_SERIAL, and `phone <what adb should do>`, which never hangs
#   bash tool/phone.sh start     starts it and waits until it answers; what follows goes to the emulator as it is
#   bash tool/phone.sh stop      ends it and waits until Windows has really taken it away
#   bash tool/phone.sh create    makes it, empty, if there is none of this name
#   bash tool/phone.sh tell <folder>   when the screen stands still: writes down what the phone says about it, and the
#                                load of the PC. Before the turn ends, because a slow real phone could show the same.
#
# Only inside a turn: bash tool/heavy.sh emulator <script>. Never the owner's own virtual phones.
export PHONE_AVD="${PHONE_AVD:-fambrella2}" PHONE_PORT="${PHONE_PORT:-5582}"
export PHONE_SERIAL="emulator-$PHONE_PORT"
# Plain `adb` means our phone too, and never another one.
export ANDROID_SERIAL="$PHONE_SERIAL" ADB_SERIAL="$PHONE_SERIAL"
export ANDROID_AVD_HOME='C:\src\fb-build\avd'
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

# phone <...>: adb for our phone, at most PHONE_LIMIT seconds, so that nothing keeps the phone from the others.
phone() { MSYS_NO_PATHCONV=1 timeout "${PHONE_LIMIT:-25}" adb -s "$PHONE_SERIAL" "$@"; }

[ "${BASH_SOURCE[0]}" = "$0" ] || return 0

set -u
home=/c/src/fb-build/avd
log="$home/$PHONE_AVD.log"
say() { echo "[phone] $*"; }

# What Windows still knows of our phone, one process a line: number, name, start, MB. Fails when Windows does not
# answer, because that is not the same as "nothing". Get-Process leaves out one that hangs while it ends, so not that.
still_there() {
  local answer
  answer="$(timeout 40 powershell.exe -NoProfile -NonInteractive -Command "$(cat <<'PS'
$owners = @(Get-NetTCPConnection -LocalPort $env:PHONE_PORT -State Listen -ErrorAction Ignore | ForEach-Object OwningProcess)
Get-CimInstance Win32_Process -Filter "Name like 'qemu-system%' or Name = 'emulator.exe'" -ErrorAction Stop |
  Where-Object { $owners -contains $_.ProcessId -or $_.CommandLine -match "-avd $env:PHONE_AVD .*-port $env:PHONE_PORT( |$)" } |
  ForEach-Object { '{0} {1} {2:HH:mm:ss} {3}' -f $_.ProcessId, $_.Name, $_.CreationDate, [int]($_.WorkingSetSize / 1MB) }
'asked'
PS
)" 2>/dev/null | tr -d '\r')"
  [ "$(tail -n 1 <<<"$answer")" = asked ] || return 1
  sed '$d' <<<"$answer"
}

# gone_within <seconds>: whether nothing is left of it by then. What is left stands in `left`.
left=""
gone_within() {
  local end=$((SECONDS + $1))
  while :; do
    if left="$(still_there)"; then [ -z "$left" ] && return 0; else left="unknown, Windows does not answer"; fi
    [ $SECONDS -lt $end ] || return 1
    sleep 2
  done
}

stop() {
  gone_within 0 && return 0
  phone emu kill >/dev/null 2>&1
  if ! gone_within 45; then
    say "does not end by itself, ending it: $left"
    local id
    for id in $(awk '$1 ~ /^[0-9]+$/ {print $1}' <<<"$left"); do MSYS_NO_PATHCONV=1 timeout 20 taskkill /F /PID "$id" >/dev/null 2>&1; done
    gone_within 45 || {
      say "NOT GONE: $left"
      say "Nobody can start $PHONE_AVD while that is there. Do not delete its lock files. Tell the coordinator; another"
      say "phone is made with: PHONE_AVD=<name> PHONE_PORT=<even port> bash tool/phone.sh create, then the line in tool/phone.sh"
      return 1
    }
  fi
  say "$PHONE_AVD has ended"
}

start() {
  local holder=""
  [ -r /c/src/fb-locks/emulator-1/pid ] && read -r holder < /c/src/fb-locks/emulator-1/pid
  { [ -n "$holder" ] && kill -0 "$holder" 2>/dev/null; } || { say "only inside a turn: bash tool/heavy.sh emulator <script>"; return 1; }
  [ -f "$home/$PHONE_AVD.avd/config.ini" ] || { say "there is no $PHONE_AVD: bash tool/phone.sh create"; return 1; }
  # Whoever has the turn is alone, so what is there now was left behind by the turn before.
  stop || return 1
  timeout 30 adb start-server >/dev/null 2>&1
  local began=$SECONDS
  # No snapshot at all: one that is being written while the phone is ended locks it for everybody.
  # The sample family lives in Istanbul, and the server goes by the time zone of the phone.
  # With `-gpu host` the map draws everything, the software renderers leave out faces and names.
  emulator -avd "$PHONE_AVD" -port "$PHONE_PORT" -no-window -no-audio -no-boot-anim -no-snapshot -no-snapstorage \
    -no-metrics -gpu host -timezone Europe/Istanbul "$@" > "$log" 2>&1 < /dev/null &
  disown
  while [ $((SECONDS - began)) -lt "${PHONE_BOOT:-300}" ]; do
    sleep 3
    if grep -q "FATAL" "$log"; then say "does not start: $(grep FATAL "$log" | head -n 1)"; stop; return 1; fi
    [ "$(PHONE_LIMIT=10 phone shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] || continue
    PHONE_LIMIT=10 phone shell pm path android >/dev/null 2>&1 || continue
    # The emulator does this itself, but only while no other one is listed.
    phone shell settings put system screen_off_timeout 2147483647 >/dev/null 2>&1
    say "$PHONE_AVD answers as $PHONE_SERIAL after $((SECONDS - began)) s"
    return 0
  done
  say "no answer after $((SECONDS - began)) s, see $log"; stop; return 1
}

# The same image and settings as the first one, with 4 GB: with 2 GB Android 16 closed our app and Bluetooth crashed.
create() {
  local from="$home/fambrella.avd/config.ini" to="$home/$PHONE_AVD.avd"
  [ ! -e "$to" ] || { say "$PHONE_AVD is there already"; return 0; }
  [ -f "$from" ] || { say "no $from to take the settings from"; return 1; }
  mkdir -p "$to"
  sed -E 's/^(hw\.ramSize *=).*/\1 4096/
    s/^(fastboot\.forceColdBoot *=).*/\1 yes/
    s/^(fastboot\.forceFastBoot|firstboot\.(bootFromDownloadableSnapshot|bootFromLocalSnapshot|saveToLocalSnapshot)) *=.*/\1 = no/' "$from" > "$to/config.ini"
  sed -E "s#^path=.*#path=C:\\\\src\\\\fb-build\\\\avd\\\\$PHONE_AVD.avd#" "$home/fambrella.ini" > "$home/$PHONE_AVD.ini"
  say "$PHONE_AVD is made"
}

tell() {
  local to="${1:?a folder}/$(date +%H%M%S)" app="${PHONE_APP:-online.fambrella.app}"
  mkdir -p "$to" || return 1
  note() { local name=$1; shift; PHONE_LIMIT=30 phone "$@" 2>&1 | tr -d '\r' > "$to/$name.txt"; }
  timeout 40 powershell.exe -NoProfile -NonInteractive -Command "$(cat <<'PS'
$o = Get-CimInstance Win32_OperatingSystem
'processor {0} %, free memory {1} MB' -f (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average, [int]($o.FreePhysicalMemory / 1KB)
$before = @{}; Get-Process | ForEach-Object { $before[$_.Id] = $_.CPU }; Start-Sleep 4
Get-Process | Where-Object { $before[$_.Id] -and $_.CPU } |
  ForEach-Object { [pscustomobject]@{ Cores = [math]::Round(($_.CPU - $before[$_.Id]) / 4, 1); Name = $_.Name; Id = $_.Id; Priority = $_.PriorityClass } } |
  Sort-Object Cores -Descending | Select-Object -First 10 | Format-Table -AutoSize
PS
)" 2>/dev/null | tr -d '\r' > "$to/pc.txt"
  note top shell 'uptime; top -b -n 1 -m 12; cat /proc/pressure/cpu /proc/pressure/memory /proc/pressure/io'
  note front shell 'dumpsys window | grep -E "mCurrentFocus|mFocusedApp"; dumpsys activity processes | grep -E "notResponding|ANR" | head -n 20'
  note frames shell dumpsys gfxinfo "$app"
  note memory shell dumpsys meminfo "$app"
  # Where every thread of an app stood when Android called it "not responding". The files themselves are closed to us.
  note anr shell 'dumpsys dropbox --print data_app_anr; dumpsys dropbox --print system_server_watchdog | head -n 400'
  note log logcat -d -t 6000
  say "written down in $to: $(head -n 1 "$to/pc.txt"); not responding: $(grep -c '^Subject:\|^ANR in' "$to/anr.txt")"
}

case "${1:-}" in
  start) shift; start "$@" ;;
  stop) stop ;;
  create) create ;;
  tell) shift; tell "$@" ;;
  *) echo "start, stop, create or tell <folder>" >&2; exit 64 ;;
esac
