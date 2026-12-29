#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Temporary: the page with the server gone, on every iOS runtime there is.
set -uo pipefail
cd "$(dirname "$0")/.."
app=io.github.lifttracker.ios; build=$1; mkdir -p build/trial
xcrun simctl list runtimes
xcrun simctl list devices available -j | python3 -c '
import json,re,sys
for r, ds in sorted(json.load(sys.stdin)["devices"].items()):
    if "iOS" not in r: continue
    f=[d for d in ds if re.search(r"^iPhone [0-9]+$", d["name"])]
    if f: print(r.split(".")[-1], f[-1]["udid"])' | tail -2 > build/trial/devices
start() { (cd ../backend && LIFTTRACKER_DATA_DIR="$PWD/../ios/build/demo-data" LIFTTRACKER_WEB_DIR="$PWD/../web/dist" nohup uv run uvicorn lifttracker_backend.main:app --port 8000 >/dev/null 2>&1 &); for _ in $(seq 30); do curl -fsS http://127.0.0.1:8000/healthz >/dev/null 2>&1 && return; sleep 1; done; }
while read -r os udid <&3; do
  echo "######## $os"
  curl -fsS http://127.0.0.1:8000/healthz >/dev/null 2>&1 || start
  xcrun simctl boot "$udid"; xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl install "$udid" "$build"
  for how in up STOP KILL; do
    server=$(pgrep -f 'uvicorn lifttracker_backend' || true)
    # shellcheck disable=SC2086
    [[ $how = up || -z "$server" ]] || kill -$how $server
    log="$PWD/build/trial/$os-$how.log"
    xcrun simctl terminate "$udid" $app >/dev/null 2>&1
    xcrun simctl launch --stdout="$log" --stderr="$log" "$udid" $app -demo web -server http://127.0.0.1:8000 -token "$(cat build/demo-token)" -AppleLanguages "(it)" -AppleLocale it_IT >/dev/null
    sleep 28
    echo "=== $os server $how"; grep -E "^(trial|host|demo)" "$log" | cut -c1-420 | sort | uniq -c | sort -rn | head -5; echo "--- in order"; grep -E "^(trial (page|start|commit|finish|fail)|host)" "$log" | cut -c1-420 | uniq | head -40
  done
  xcrun simctl shutdown "$udid"
done 3<build/trial/devices
