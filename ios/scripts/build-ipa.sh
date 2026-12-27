#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds liftTracker-<version>-unsigned.ipa: iPhone app with the watch app inside, without any Apple Account.
# Every bundle gets an ad-hoc signature that carries its entitlements, so that a signing tool can read
# what the app asks for.
# Also liftTracker-<version>-iphone-only.ipa, without the watch app and Apple Health: signing programs that know neither
# would leave a watch app that does not belong to the renamed iPhone app, and iOS refuses to install that.
set -euo pipefail
cd "$(dirname "$0")/.."
version="${1:-0.1.0}"
number="${2:-1}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ || ! "$number" =~ ^[0-9]+$ ]]; then echo "Usage: build-ipa.sh X.Y.Z N"; exit 1; fi

rm -rf build/device build/Payload
xcodegen generate --quiet
xcodebuild -project LiftTracker.xcodeproj -scheme LiftTracker -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath build/device \
  MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$number" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" -quiet build

mkdir -p build/Payload
cp -R build/device/Build/Products/Release-iphoneos/LiftTracker.app build/Payload/
app=build/Payload/LiftTracker.app
watch="$app/Watch/LiftTrackerWatch.app"
test -d "$watch"
widgets="$app/PlugIns/LiftTrackerWidgets.appex"
test -d "$widgets"
if [[ -f build/page/web/index.html ]]; then test -f "$app/web/catalog.json"; fi
codesign --force --sign - --entitlements Watch/LiftTrackerWatch.entitlements --timestamp=none "$watch"
codesign --force --sign - --timestamp=none "$widgets"
codesign --force --sign - --entitlements App/LiftTracker.entitlements --timestamp=none "$app"
for bundle in "$watch" "$app"; do
  codesign -d --entitlements - --xml "$bundle" 2>/dev/null | grep -q com.apple.developer.healthkit
done
test "$(plutil -extract WKCompanionAppBundleIdentifier raw "$watch/Info.plist")" = "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")"
# Series 4 to 8 and the SE run arm64_32, newer watches arm64.
lipo "$watch/LiftTrackerWatch" -verify_arch arm64_32
lipo -archs "$watch/LiftTrackerWatch"

ipa="liftTracker-$version-unsigned.ipa"
rm -f "build/$ipa"
(cd build && zip -qry "$ipa" Payload)

rm -rf "$app/Watch"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep --strict "$app"
phone="liftTracker-$version-iphone-only.ipa"
rm -f "build/$phone"
(cd build && zip -qry "$phone" Payload)
ls -lh build/*.ipa
