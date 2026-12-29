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
for build in "$@"; do
  echo "######## $build"
  curl -fsS http://127.0.0.1:8000/healthz >/dev/null 2>&1 || start
  xcrun simctl uninstall "$udid" $app; xcrun simctl install "$udid" "$build"
  run up 25
  pkill -9 -f 'uvicorn lifttracker_backend'
  run A 16 -variant A
  xcrun simctl spawn "$udid" log show --last 20s --style compact --predicate '(process CONTAINS "WebContent" OR (process == "LiftTracker" AND subsystem == "com.apple.WebKit")) AND messageType != debug' 2>/dev/null | cut -c1-260 | tail -60 | sed 's/^/oslog /'
  [[ $build == build/sim/* ]] && for v in B C D E F G H; do run $v 16 -variant $v; done
done
true
