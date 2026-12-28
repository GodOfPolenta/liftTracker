#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
set -x
adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell dumpsys package com.google.android.webview | grep versionName
for c in "oldapp-oldpage old.apk 8766" "oldapp-newpage old.apk 8765" "newapp-newpage new.apk 8765"; do set -- $c; timeout 240 node tools/keyboard-trial/drive.mjs "$1" "/tmp/$2" "$3"; done
set +x
# Small pictures in the log, to look at them without the artifact.
for f in /tmp/out/*-{0,1-closed,2-open,4-long,5-back}.png; do convert "$f" -resize 360x -colors 32 /tmp/s.png && echo "PIC $(basename "$f") $(base64 -w0 /tmp/s.png)"; done
exit 0
