#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Temporary: ways to show the saved page with the server gone on iOS 27.
set -uo pipefail
cd "$(dirname "$0")/.."
app=io.github.lifttracker.ios; mkdir -p build/trial
udid=$(xcrun simctl list devices available -j | python3 -c '
import json,re,sys
print([d["udid"] for r, ds in sorted(json.load(sys.stdin)["devices"].items()) if "iOS" in r for d in ds if re.search(r"^iPhone [0-9]+$", d["name"])][-1])')
start() { (cd ../backend && LIFTTRACKER_DATA_DIR="$PWD/../ios/build/demo-data" LIFTTRACKER_WEB_DIR="$PWD/../web/dist" nohup uv run uvicorn lifttracker_backend.main:app --port 8000 >/dev/null 2>&1 &); for _ in $(seq 30); do curl -fsS http://127.0.0.1:8000/healthz >/dev/null 2>&1 && return; sleep 1; done; }
run() { # name wait args
  local log="$PWD/build/trial/$1.log" wait=$2; shift 2
  xcrun simctl terminate "$udid" $app >/dev/null 2>&1
  xcrun simctl launch --stdout="$log" --stderr="$log" "$udid" $app -demo web -server http://127.0.0.1:8000 -token "$(cat build/demo-token)" "$@" -AppleLanguages "(it)" -AppleLocale it_IT >/dev/null
  sleep "$wait"
  echo "=== $(basename "$log")"; grep -E "^(trial (page|start|commit|finish|fail|native|variant)|host)" "$log" | cut -c1-330 | uniq | head -30
}
xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
new=$1 old=$2
curl -fsS http://127.0.0.1:8000/healthz >/dev/null 2>&1 || start
xcrun simctl install "$udid" "$new"; run up 25 >/dev/null
pkill -9 -f 'uvicorn lifttracker_backend'
sleep 20
# Mixed, so that the order does not decide.
for round in 1 2 3 4 5 6; do
  for v in $(python3 -c "import random; v=['new-A','old-A','new-D','new-E','new-G']; random.seed($round); random.shuffle(v); print(*v)"); do
    if [[ $v == old-* ]]; then app_path=$old; else app_path=$new; fi
    [[ ${installed:-$new} == "$app_path" ]] || xcrun simctl install "$udid" "$app_path"
    installed=$app_path
    rm -f "build/trial/$v-$round.log"
    run "$v-$round" 11 -variant "${v#*-}" >/dev/null
    log=build/trial/$v-$round.log
    if grep -q "host ownTabs" "$log"; then how=OK; elif grep -q "trial commit" "$log"; then how=HANGS; else how="NO COMMIT"; fi
    echo "RESULT $(date +%T) round=$round $v $how saved=$(grep -c 'host saved page' "$log")"
  done
done
true
