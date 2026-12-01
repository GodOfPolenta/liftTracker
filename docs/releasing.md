# Releasing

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
