#!/usr/bin/env bash
# Everything that must be green before a commit. Run it from anywhere.
set -euo pipefail
cd "$(dirname "$0")/.."
heavy() { bash ../tool/heavy.sh flutter flutter --suppress-analytics "$@"; }

dart run tool/l10n.dart
dart format --output=none --set-exit-if-changed lib test tool
heavy analyze --no-pub
heavy test --no-pub
# The same app with everything left out that a build can leave out.
heavy test --no-pub \
  --dart-define=FB_HEALTH=false \
  --dart-define=FB_SEND_SMS=false \
  --dart-define=FB_SPECIAL_USE=false \
  --dart-define=FB_BILLING=false \
  test/app/switches_test.dart
