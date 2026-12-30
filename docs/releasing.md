# Releasing

Android and Wear OS first, with [Google Play](#google-play-internal-test) for testers; [iPhone and Apple Watch](#iphone-and-apple-watch-testflight) are at the end.

A release is created by pushing a tag `vX.Y.Z` (or `vX.Y.Z-suffix` for a test build).
The `Release` workflow builds the APKs signed with the project's release key, creates
the GitHub Release with generated notes and attaches `liftTracker-X.Y.Z.apk` (phone),
`liftTracker-wear-X.Y.Z.apk` (watch) and their SHA-256. Releases below `1.0.0` and tags
with a suffix are marked as pre-releases.

`versionName` is `X.Y.Z[-suffix]`; `versionCode` is `X·10000 + Y·100 + Z`, so minor and
patch are at most 99 and two builds with the same `X.Y.Z` cannot both be installed as
updates.

## One-time setup: the release key (maintainer, Windows)

The same key must sign every release, forever: Android and Obtainium only update an app
signed with the same key. Losing it means every user must uninstall and reinstall.

1. Install a JDK, which provides `keytool` (PowerShell):

   ```powershell
   winget install EclipseAdoptium.Temurin.17.JDK
   ```

   Close and reopen PowerShell afterwards.

2. Create the key in a folder that is **not** inside the repository:

   ```powershell
   cd $HOME\Documents
   keytool -genkeypair -v -keystore lifttracker-release.jks -alias lifttracker `
     -keyalg RSA -keysize 4096 -validity 36500
   ```

   Choose a long password (at least 16 characters). Name and organisation can be
   anything, e.g. `liftTracker`. If asked for a separate key password, use the same one.

3. Convert the key to text for GitHub:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Documents\lifttracker-release.jks")) |
     Set-Content "$HOME\Documents\lifttracker-release.b64.txt"
   ```

4. On GitHub: repository → Settings → Secrets and variables → Actions → New repository
   secret. Create four secrets:

   | Name | Value |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | The whole content of `lifttracker-release.b64.txt` |
   | `ANDROID_KEYSTORE_PASSWORD` | The password |
   | `ANDROID_KEY_ALIAS` | `lifttracker` |
   | `ANDROID_KEY_PASSWORD` | The password (same as above) |

5. Delete `lifttracker-release.b64.txt`. Keep `lifttracker-release.jks` and the password
   in a password manager or another safe backup (not in the repository, not in a chat).

## Making a release

Either push a tag:

```powershell
git tag v0.1.0
git push origin v0.1.0
```

or, without a local clone, start it from the website: **Actions → Release → Run
workflow**, branch `main`, and type the new tag (e.g. `v0.1.1`). The workflow creates
the tag on the current `main` together with the release.

Then watch the `Release` workflow under the repository's Actions tab.

## Installing and updating on the phone

- **Obtainium** (automatic updates): Add app → URL of the GitHub repository. Enable
  "Include prereleases" while the app is below 1.0.
- **By hand:** download the APK from the release page and open it.

Debug builds (from CI artifacts or a developer) use the application id
`io.github.lifttracker.app.debug`, so they install next to the released app.

## Google Play (internal test)

Up to 100 people, invited by the address of their Google Account, install the phone and watch apps from the Play Store and get their updates there
(ADR 0035). GitHub releases go on as before, with their own signature.

### One-time setup of the account

1. A [Play Console](https://play.google.com/console/signup) account: 25 USD, once. Google shows the legal name, the country and the
   developer's email of a personal account; the address too if the app earns money.
2. *Create app*: name `liftTracker`, an app, free.
3. **Signature.** Let Google make its own key: ours only signs what is uploaded. The app of the Play Store and the one of GitHub then have different
   signatures, so going from one to the other means removing the app first: sync with the server, or save a backup file, before.
4. *Testing → Internal testing*: a list with the testers' addresses, and an email address for their remarks. Copy the link for the testers.

### Sending a bundle

The `Release` workflow leaves `google-play-X.Y.Z` among the artifacts of its run. Unzip it: `phone-X.Y.Z.aab` goes in *Internal testing → Create new
release* with the phones chosen at the top of the page, `watch-X.Y.Z.aab` in the same place with *Wear OS only*. Google takes each version code only
once, so every upload needs a new release tag. The code of the watch app is the one of the phone plus 100,000,000.

The first time, add the watch in *Test and release → Advanced settings → Form factors → Add form factor → Wear OS*
([Google's guide](https://support.google.com/googleplay/android-developer/answer/13295490)). Publishing for everybody needs a screenshot of the
watch and Google's review of its quality rules too.

### Answers for Google's forms

Google asks for some of these already in the internal test, for others only later. When the app changes, change them too.

| Question | Answer |
| --- | --- |
| Privacy policy | `https://github.com/PolentaLabs/liftTracker/blob/main/docs/privacy.md` |
| Ads | No |
| Category, age | Health and fitness; adults |
| Access to the app | Everything opens without an account: the first page offers to begin. A server of one's own is optional |
| Health features | Activity and fitness. Not a medical device, no diagnosis |
| Health Connect, body measurements | Weight, height, fat, lean, bone and water mass: the person's trend next to the loads lifted |
| Health Connect, heart | Heart rate, at rest, its variability, VO₂ max: how hard a workout was and how the person recovers |
| Health Connect, activity | Steps, exercise, distance, elevation, speed, energy: days with sport outside the gym |
| Health Connect, sleep | Recovery, next to the training of the day before |
| Foreground service `connectedDevice` | Keeps the Bluetooth link to a treadmill or a watch during a workout with the screen off. Started by the person; stopping it would lose the recording |
| Foreground service `mediaPlayback` | Plays a beep of a second at the end of a rest, if the person turned it on |
| Exact alarms | The app is a rest timer: the end of a rest has to be signalled on the second with the screen off |

Google wants a short video for each kind of foreground service: connecting a treadmill or a watch in the app, and a rest that ends with the beep.
Its description of `mediaPlayback` speaks of music and video started by the person, so that answer may be refused.

## iPhone and Apple Watch (TestFlight)

The `TestFlight` workflow builds the iPhone app with the watch app inside, lets Apple sign it and uploads it to App Store
Connect (ADR 0034). It needs a membership of the [Apple Developer Program](https://developer.apple.com/programs/enroll/), paid every
year. Everything happens in the browser; no Mac is needed.

### One-time setup

1. **Agreements.** In [App Store Connect](https://appstoreconnect.apple.com/business) accept the agreements that wait for you.
2. **Identifiers.** On [Identifiers](https://developer.apple.com/account/resources/identifiers/list) add three of the kind
   *App IDs → App*, *Explicit*:

   | Bundle ID | Capability to tick |
   | --- | --- |
   | `io.github.lifttracker.ios` | HealthKit |
   | `io.github.lifttracker.ios.watchkitapp` | HealthKit |
   | `io.github.lifttracker.ios.widgets` | none |

   An identifier belongs to one team in the world. In a copy of this project choose your own, and write it as a
   [repository variable](https://docs.github.com/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables) `IOS_BUNDLE_ID`; the other two add
   `.watchkitapp` and `.widgets` to it.
3. **App.** In [App Store Connect](https://appstoreconnect.apple.com/apps) *+ → New App*: iOS, a name (unique in the store, it can be
   changed later), the first of the three identifiers, any SKU such as `lifttracker`.
4. **Key.** In [Users and Access → Integrations](https://appstoreconnect.apple.com/access/integrations/api) make a *Team Key* with the
   role **Admin**: Apple signs in its cloud only for that role. The file `.p8` can be downloaded once.
5. **Secrets.** On GitHub: Settings → Environments → *New environment* `testflight`; under *Deployment branches and tags* allow only
   `main`, then add these environment secrets:

   | Name | Value |
   | --- | --- |
   | `APPSTORE_KEY_ID` | Key ID, next to the key |
   | `APPSTORE_ISSUER_ID` | Issuer ID, above the list of keys |
   | `APPSTORE_KEY_P8` | The whole content of the `.p8` file, opened with Notepad |
   | `APPSTORE_TEAM_ID` | Team ID, on the [membership page](https://developer.apple.com/account#MembershipDetailsCard) |

   Keep the `.p8` file in a password manager, not in the repository or in a chat. A key that got out is revoked on the page of step 4.

### Sending a version

Each app goes out only when something changes for the people who use it: a fix for Android alone is a release for Android alone, and the
other way round. The web pages reach people connected to a server with its update, on the iPhone too, whose saved copy renews itself; only
those who use the app without a server need a new app for them.

**Actions → TestFlight → Run workflow**, branch `main`. The build number grows by itself. Keep the version (`1.0.0`) as long as you can:
Apple reviews the first build of every new version before people outside your team get it. After the upload Apple needs some minutes to
process the build, then it appears in *App Store Connect → TestFlight*.

GitHub has few Macs with Xcode 27: a run still queued after 15 minutes is cancelled, and the workflow `Mac retry` starts it again,
up to 7 times. In a hurry, choose `macos-26-intel` under *GitHub's Mac*: it starts at once and builds with Xcode 26, which Apple
accepts until April 2027.

- **Internal testers**, up to 100, are users of your App Store Connect team; they get a build at once.
- **External testers**, up to 10,000, need an email address or a public link, and Apple's review of the first build.
- A build stops opening 90 days after its upload: send a new one before.
