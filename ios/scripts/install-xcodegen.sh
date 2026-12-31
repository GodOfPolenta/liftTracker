#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# For GitHub Actions: the released XcodeGen. Homebrew has no ready build for Intel Macs and compiles it for 8 minutes.
set -euo pipefail
version=2.49.1
sum=85a9fc411a8d0c1679093b9cd56f6cc4d6b360758eb8a0819cc730e10730f63b
curl -fsSL --retry 3 -o "$RUNNER_TEMP/xcodegen.zip" \
  "https://github.com/yonaskolb/XcodeGen/releases/download/$version/xcodegen.zip"
echo "$sum  $RUNNER_TEMP/xcodegen.zip" | shasum -a 256 -c -
unzip -q "$RUNNER_TEMP/xcodegen.zip" -d "$RUNNER_TEMP"
echo "$RUNNER_TEMP/xcodegen/bin" >>"$GITHUB_PATH"
