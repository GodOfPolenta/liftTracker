#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Puts the web app without a server (docs/adr/0029) where project.yml takes it for the bundle. XcodeGen runs it
# before every generation. Also the icons of the exercises for the watch app. Without web/dist-local the folder stays empty, and the app only offers a server.
set -euo pipefail
cd "$(dirname "$0")/.."
from=../web/dist-local
to=build/page/web
rm -rf "$to"
mkdir -p "$to"
if [[ -f "$from/index.html" ]]; then
  cp -R "$from/." "$to/"
  rm -f "$to/sw.js" # the files are already on the phone
else
  echo "No page in web/dist-local: this app will only work with a server (see README.md)"
fi

# The icons of the exercises for the watch app; those of the folder `drawn` are not used there. Small JPEGs, at the largest
# size drawn (96 points, two pixels each).
icons=build/icons/exercise-icons
rm -rf "$icons"
mkdir -p "$icons/woman"
if [[ "$(uname)" == Darwin ]]; then
  for folder in . woman; do
    swift scripts/icons.swift "../web/public/exercise-icons/$folder" "$icons/$folder" 192
  done
  # As many as there are, or the watch would silently miss some.
  made=$(find "$icons" -name '*.jpg' | wc -l)
  wanted=$(find ../web/public/exercise-icons -name '*.webp' -not -path '*/drawn/*' | wc -l)
  [[ "$made" -eq "$wanted" ]] || { echo "Only $made of $wanted icons for the watch app"; exit 1; }
  echo "Icons for the watch app: $((made)), $(find "$icons" -name '*.jpg' -print0 | xargs -0 cat | wc -c) bytes"
else
  echo "Not a Mac: the watch app will have no icons"
fi
