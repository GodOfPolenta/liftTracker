#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds liftTracker-<version>-unsigned.ipa: iPhone app with the watch app inside, without any Apple Account.
# The archive it comes from stays in build/LiftTracker.xcarchive: scripts/testflight.sh signs that one for Apple.
# Every bundle gets an ad-hoc signature that carries its entitlements, so that a signing tool can read
# what the app asks for.
set -euo pipefail
cd "$(dirname "$0")/.."
version="${1:-0.1.0}"
number="${2:-1}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ || ! "$number" =~ ^[0-9]+(\.[0-9]+)?$ ]]; then echo "Usage: build-ipa.sh X.Y.Z N[.M]"; exit 1; fi

archive=build/LiftTracker.xcarchive
rm -rf build/device build/Payload "$archive"
xcodegen generate --quiet
xcodebuild -project LiftTracker.xcodeproj -scheme LiftTracker -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath build/device -archivePath "$archive" \
  MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$number" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" -quiet archive

# Only the iPhone app may be at the top of the archive, or Apple's tools do not take it for an app.
test "$(ls "$archive/Products/Applications")" = LiftTracker.app
plutil -extract ApplicationProperties xml1 -o - "$archive/Info.plist" >/dev/null
app="$archive/Products/Applications/LiftTracker.app"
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
# `lipo -verify_arch` with two names is refused by Xcode 27.
archs=" $(lipo -archs "$watch/LiftTrackerWatch") "
echo "Watch:$archs"
for arch in arm64_32 arm64; do [[ "$archs" == *" $arch "* ]] || { echo "The watch app has no $arch"; exit 1; }; done

# Without them the App Store refuses the upload.
test -f "$app/PrivacyInfo.xcprivacy"
test -f "$watch/PrivacyInfo.xcprivacy"

mkdir -p build/Payload
cp -R "$app" build/Payload/
ipa="liftTracker-$version-unsigned.ipa"
rm -f "build/$ipa"
(cd build && zip -qry "$ipa" Payload)
ls -lh "build/$ipa"
