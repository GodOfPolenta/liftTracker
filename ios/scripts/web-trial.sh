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
new=$1 old=$2
# The hang comes only in the first minutes of a device: each way gets a device just erased.
for way in old-A new-A new-up new-D; do
  xcrun simctl shutdown "$udid" 2>/dev/null; xcrun simctl erase "$udid"
  xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
  curl -fsS http://127.0.0.1:8000/healthz >/dev/null 2>&1 || start
  if [[ $way == old-* ]]; then xcrun simctl install "$udid" "$old"; else xcrun simctl install "$udid" "$new"; fi
  rm -f build/trial/*.log
  run first 25 | grep -c ownTabs
  [[ $way == new-up ]] || pkill -9 -f 'uvicorn lifttracker_backend'
  for n in 1 2 3 4 5; do
    log=build/trial/$way-$n.log
    wait=14; [[ $n == 1 ]] && wait=50
    SECONDS=0
    run "$way-$n" $wait -variant "${way#*-}" >/dev/null
    if grep -q "host ownTabs" "$log"; then how=OK; elif grep -q "trial commit" "$log"; then how=HANGS; else how="NO COMMIT"; fi
    echo "RESULT $(date +%T) $way n=$n after ${SECONDS}s: $how"
  done
done
true
