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

# The icons of the exercises for the watch app; those of the folder `drawn` are not used there.
icons=build/icons/exercise-icons
rm -rf "$icons"
mkdir -p "$icons/woman"
cp ../web/public/exercise-icons/*.webp "$icons/"
cp ../web/public/exercise-icons/woman/*.webp "$icons/woman/"
