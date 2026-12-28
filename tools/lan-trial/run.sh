#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Temporary: the local network question on an Android 17 emulator.
P=io.github.lifttracker.app.debug; mkdir -p /tmp/out
TOKEN=$(grep -m1 '^lt_' /tmp/8765.log)
dump() { for _ in 1 2 3 4; do adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1 && adb shell cat /sdcard/u.xml && return; sleep 1; done; }
texts() { dump | grep -oE 'text="[^"]+"' | sort -u | cut -c1-170 | tr '\n' ' '; }
tap() { local b; b=$(dump | grep -oE "text=\"$1\"[^>]*bounds=\"\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]\"" | head -1 | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9\n' ' '); [ -n "$b" ] || { echo "no button $1"; return 1; }; set -- $b; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); }
look() { echo "== $1: $(texts)"; adb shell dumpsys package $P | grep -E 'ACCESS_LOCAL_NETWORK: granted' | head -1; adb exec-out screencap -p > "/tmp/out/$1.png"; }
code() { curl -s -X POST -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8765/api/v1/pairings | python3 -c 'import json,sys; print(json.load(sys.stdin)["code"])'; }
pair() { adb shell "am start -a android.intent.action.VIEW -d 'lifttracker://pair?server=$1&code=$2'" >/dev/null; for _ in 1 2 3 4 5 6 7 8; do sleep 3; tap Connect && return; done; }
fresh() { adb uninstall $P >/dev/null 2>&1; adb install -r /tmp/new.apk | tail -1; }
LAN=http%3A%2F%2F10.0.2.2%3A8765
fresh; pair $LAN "$(code)"; sleep 4; look 1-question
tap Allow; sleep 12; look 2-allowed
adb shell pm revoke $P android.permission.ACCESS_LOCAL_NETWORK; adb shell am force-stop $P
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 10; look 3-start-after-update
tap Allow; sleep 12; look 4-start-allowed
fresh; pair $LAN "$(code)"; sleep 4; tap "Don.t allow" || tap "Don’t allow"; sleep 16; look 5-refused
tap "App settings"; sleep 4; look 6-settings
fresh; pair http%3A%2F%2F10.0.2.2.nip.io%3A8765 "$(code)"; sleep 5; look 7-name-of-a-local-address
fresh; pair https%3A%2F%2Fexample.com ABCD2345; sleep 8; look 8-public
fresh; adb shell pm grant $P android.permission.BLUETOOTH_CONNECT; adb shell pm grant $P android.permission.BLUETOOTH_SCAN; pair $LAN "$(code)"; sleep 12; look 9-bluetooth-allowed
for f in /tmp/out/{1,4,5}-*.png; do convert "$f" -resize 360x -colors 32 /tmp/s.png && echo "PIC $(basename "$f") $(base64 -w0 /tmp/s.png)"; done
exit 0
