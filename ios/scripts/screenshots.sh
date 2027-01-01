#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Starts debug builds in the simulators and saves one picture per demo screen in build/screens.
set -euo pipefail
cd "$(dirname "$0")/.."
out=build/screens
mkdir -p "$out"
xcodegen generate --quiet
failed="" # both are built, so that one run shows the errors of both
xcodebuild -project LiftTracker.xcodeproj -scheme LiftTracker -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath build/sim CODE_SIGN_IDENTITY="-" -IDEBuildingContinueBuildingAfterErrors=YES -quiet build || failed=1
xcodebuild -project LiftTracker.xcodeproj -scheme LiftTrackerWatch -configuration Debug \
  -destination 'generic/platform=watchOS Simulator' -derivedDataPath build/simwatch CODE_SIGN_IDENTITY="-" -IDEBuildingContinueBuildingAfterErrors=YES -quiet build || failed=1
[ -z "$failed" ] || exit 1

device() { # name pattern -> udid of the newest one
  xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = [d for r, ds in sorted(json.load(sys.stdin)["devices"].items()) for d in ds if re.search(sys.argv[1], d["name"])]
print(found[-1]["udid"] if found else "")' "$1"
}
shoot() { # udid bundle file wait args...
  local udid=$1 bundle=$2 file=$3 wait=$4
  shift 4
  xcrun simctl terminate "$udid" "$bundle" >/dev/null 2>&1 || true
  xcrun simctl launch --stdout="$PWD/$out/$file.log" --stderr="$PWD/$out/$file.log" "$udid" "$bundle" "$@" >/dev/null
  sleep "$wait"
  xcrun simctl io "$udid" screenshot "$out/$file.png" >/dev/null 2>&1
  # Still running, not crashed.
  # The list first in a variable: grep -q closes the pipe early, which pipefail takes for a failure.
  local running
  running=$(xcrun simctl spawn "$udid" launchctl list)
  grep -q "$bundle" <<<"$running" || { echo "::error::$file: the app is not running"; failed=1; }
}
failed=0

phone=$(device '^iPhone [0-9]+$')
xcrun simctl boot "$phone"; xcrun simctl bootstatus "$phone" -b >/dev/null
xcrun simctl status_bar "$phone" override --time 9:41 --batteryLevel 100 || true
xcrun simctl install "$phone" build/sim/Build/Products/Debug-iphonesimulator/LiftTracker.app
app=io.github.lifttracker.ios
for screen in welcome server pair pair-failed web-error settings health check treadmill-search treadmill-connected treadmill-countdown \
  treadmill-recording treadmill-range treadmill-ending treadmill-finished treadmill-warning machine-recording machine-finished rest; do
  shoot "$phone" $app "phone-$screen" 4 -demo "$screen" -AppleLanguages "(it)" -AppleLocale it_IT
done
if [[ -f build/demo-token ]]; then
  shoot "$phone" $app phone-web 25 -demo web -server http://127.0.0.1:8000 -token "$(cat build/demo-token)" -AppleLanguages "(it)" -AppleLocale it_IT
  grep -q "host ownTabs" "$out/phone-web.log" || { echo "::error::the page did not reach the app"; failed=1; }
  # The server that does not answer, then the one that is gone: the page kept on the phone opens, with the person still
  # connected (without the server only its own data can tell it).
  server=$(pgrep -f 'uvicorn lifttracker_backend')
  for how in STOP KILL; do
    # shellcheck disable=SC2086
    kill -$how $server
    shoot "$phone" $app "phone-web-$how" 30 -demo web -server http://127.0.0.1:8000 -token "$(cat build/demo-token)" -AppleLanguages "(it)" -AppleLocale it_IT
    for line in "host saved page" "host ownTabs"; do
      grep -q "$line" "$out/phone-web-$how.log" || { echo "::error::server $how: no '$line'"; failed=1; }
    done
  done
fi
if [[ -f build/page/web/index.html ]]; then
  # The check in App/Demo/DemoPhonePage.swift begins, reloads the page and says how it went. The second start finds the data
  # of the first.
  shoot "$phone" $app phone-local 45 -demo phone-local -AppleLanguages "(it)" -AppleLocale it_IT
  shoot "$phone" $app phone-local-again 30 -demo phone-local -AppleLanguages "(it)" -AppleLocale it_IT
  for file in phone-local phone-local-again; do
    grep "^demo " "$out/$file.log" || true
    grep -q "^host ownTabs" "$out/$file.log" || { echo "::error::$file: the page in the app did not reach it"; failed=1; }
    grep -q "^demo ok" "$out/$file.log" || { echo "::error::$file: the check of the page failed"; failed=1; }
  done
  if grep -q '"begin":true' "$out/phone-local-again.log"; then
    echo "::error::the data did not survive a restart of the app"
    failed=1
  fi
fi
xcrun simctl ui "$phone" appearance dark
for screen in settings treadmill-recording treadmill-warning rest; do shoot "$phone" $app "phone-dark-$screen" 4 -demo "$screen"; done
xcrun simctl ui "$phone" content_size accessibility-large
for screen in settings treadmill-recording; do shoot "$phone" $app "phone-large-$screen" 4 -demo "$screen" -AppleLanguages "(it)"; done
xcrun simctl shutdown "$phone"

for size in 'SE.*40mm' 'SE.*44mm'; do
  watch=$(device "$size")
  [[ -n "$watch" ]] || { echo "::warning::no simulator $size"; continue; }
  name="watch-$(sed 's/.*\*//' <<<"$size")"
  xcrun simctl boot "$watch"; xcrun simctl bootstatus "$watch" -b >/dev/null
  xcrun simctl install "$watch" build/simwatch/Build/Products/Debug-watchsimulator/LiftTrackerWatch.app
  for screen in none set rest rest-over superset warmup bodyweight long undo complete held-goal held-side held-lead held-running \
    held-load cardio cardio-idle cardio-goal cardio-free cardio-far cardio-far-set cardio-rest cardio-no-heart dimmed-cardio \
    stop dimmed dimmed-held more home home-long home-one list picked finish delete hint all-done saved \
    dimmed-home superset-next superset-hint rest-superset rest-long rest-held rest-load exercises exercises-done dimmed-superset picture picture-superset picture-held; do
    shoot "$watch" $app.watchkitapp "$name-$screen" 4 -demo "$screen" -AppleLanguages "(it)" -AppleLocale it_IT
  done
  xcrun simctl shutdown "$watch"
done
exit "$failed"
