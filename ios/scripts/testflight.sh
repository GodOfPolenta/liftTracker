#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Signs the archive of build-ipa.sh with Apple's cloud certificate and uploads it to App Store Connect (docs/adr/0034).
# From the environment: APPSTORE_KEY_ID, APPSTORE_ISSUER_ID, APPSTORE_TEAM_ID, API_PRIVATE_KEYS_DIR with AuthKey_<id>.p8.
set -euo pipefail
cd "$(dirname "$0")/.."
key="$API_PRIVATE_KEYS_DIR/AuthKey_$APPSTORE_KEY_ID.p8"
test -s "$key"
rm -rf build/export build/check
mkdir -p build/check

cat >build/ExportOptions.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>export</string>
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>$APPSTORE_TEAM_ID</string>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath build/LiftTracker.xcarchive -exportPath build/export \
  -exportOptionsPlist build/ExportOptions.plist -allowProvisioningUpdates \
  -authenticationKeyPath "$key" -authenticationKeyID "$APPSTORE_KEY_ID" -authenticationKeyIssuerID "$APPSTORE_ISSUER_ID"

ipa=build/export/LiftTracker.ipa
unzip -q "$ipa" -d build/check
app=build/check/Payload/LiftTracker.app
for bundle in "$app" "$app/Watch/LiftTrackerWatch.app"; do
  codesign --verify --strict "$bundle"
  codesign -d --entitlements - --xml "$bundle" 2>/dev/null | grep -q com.apple.developer.healthkit ||
    { echo "Apple Health is missing in $(basename "$bundle"): tick HealthKit on its identifier (docs/releasing.md)"; exit 1; }
done
xcrun altool --upload-app --type ios --file "$ipa" --apiKey "$APPSTORE_KEY_ID" --apiIssuer "$APPSTORE_ISSUER_ID"
