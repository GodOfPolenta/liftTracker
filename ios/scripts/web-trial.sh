#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Temporary: how long the saved page takes with the server silent or gone, and where it waits when it hangs.
set -uo pipefail
cd "$(dirname "$0")/.."
app=io.github.lifttracker.ios; mkdir -p build/trial
udid=$(xcrun simctl list devices available -j | python3 -c '
import json,re,sys
print([d["udid"] for r, ds in sorted(json.load(sys.stdin)["devices"].items()) if "iOS" in r for d in ds if re.search(r"^iPhone [0-9]+$", d["name"])][-1])')
start() { (cd ../backend && LIFTTRACKER_DATA_DIR="$PWD/../ios/build/demo-data" LIFTTRACKER_WEB_DIR="$PWD/../web/dist" nohup uv run uvicorn lifttracker_backend.main:app --port 8000 >/dev/null 2>&1 &); for _ in $(seq 30); do curl -fsS -m 2 http://127.0.0.1:8000/healthz >/dev/null 2>&1 && return; sleep 1; done; }
run() { # name way limit
  local log="$PWD/build/trial/$1.log" t0 i
  xcrun simctl terminate "$udid" $app >/dev/null 2>&1
  t0=$(python3 -c 'import time;print(int(time.time()*1000))')
  xcrun simctl launch --stdout="$log" --stderr="$log" "$udid" $app -demo web -server http://127.0.0.1:8000 -token "$(cat build/demo-token)" -variant "$2" -AppleLanguages "(it)" -AppleLocale it_IT >/dev/null
  for i in $(seq "$3"); do grep -q "trial ownTabs" "$log" 2>/dev/null && break; sleep 1; done
  how=OK; grep -q "trial ownTabs" "$log" || how=HANGS
  echo "RESULT $1 $how load=$(uptime | sed 's/.*averages*: //') $(awk -v t="$t0" '/^trial/{printf "%s+%.1f ", $2, ($3-t)/1000}' "$log")"
  [[ $how == HANGS || $1 == *-stop ]] || return 0
  if [[ $how == HANGS ]]; then
    app_pid=$(xcrun simctl spawn "$udid" launchctl list | awk -v a="$app" 'index($3, a) {print $1; exit}')
    echo "SAMPLE app $app_pid"; sample "$app_pid" 2 -mayDie 2>/dev/null | sed -n '/Call graph/,/Total number/p' | head -70 | cut -c1-230
  fi
  echo "LOG $1"
  xcrun simctl spawn "$udid" log show --last 90s --info --debug --style compact --predicate '(process == "LiftTracker" OR process CONTAINS "WebContent") AND (subsystem BEGINSWITH "com.apple.WebKit" OR category CONTAINS[c] "keyboard" OR eventMessage CONTAINS[c] "javascript")' 2>/dev/null |
    grep -viE "ResourceLoad|SubresourceLoader|memory|font|image" | cut -c1-260 | awk '!seen[substr($0,25,120)]++' | head -260
}
for round in 1 2; do
  for way in P N; do
    xcrun simctl shutdown "$udid" 2>/dev/null; xcrun simctl erase "$udid"
    xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
    start; xcrun simctl install "$udid" "$1"
    run "$round-$way-up" $way 90
    sleep 8 # the page is being kept
    pkill -STOP -f 'uvicorn lifttracker_backend'
    run "$round-$way-stop" $way 50
    pkill -KILL -f 'uvicorn lifttracker_backend'
    run "$round-$way-kill" $way 75
  done
done
true
