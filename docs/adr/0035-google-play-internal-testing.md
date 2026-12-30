# 0035. Android app to testers through Google Play's internal test

Date: 2026-12-29 · Status: Accepted, changed on 2026-12-30 (signature, watch)

## Context

The Android app is installed from GitHub releases, by hand or with Obtainium. That asks a lot of somebody who only wants to try it. From 2027
Google also extends to all countries the rule that an app installed outside its store must come from a verified developer.

## Decision

- **The internal test of Google Play**, up to 100 invited people, beside the GitHub releases and not instead of them.
- **A key made by Google** for the Play Store; the release key signs the APKs on GitHub, and the uploads to Google. First we meant to
  give Google the release key, so that an installed app could move from one place to the other with its data; nearly nobody has the app from GitHub
  yet, and one key less leaves its owner's hands.
- **The same build.** The `Release` workflow makes the bundle for Google together with the APKs. It is an artifact of the run, not a file of the
  release, because nobody can install it.
- **All languages in every install**, as in the APK.
- **The watch app too**, a day after the phone. On Google Play it must have the id of its phone app, so ours went from `io.github.lifttracker.wear`
  to `io.github.lifttracker.app`, on GitHub as well: one id is simpler than two. Its version codes start from 100,000,000, because Google takes each
  code once among phone and watch.
- **Uploaded by hand** until the account works; then a workflow can do it.

## Consequences

- 25 USD once. The developer's legal name, country and email are to be taken as visible to the testers.
- An app from GitHub must be removed before the one of the Play Store is installed, and the other way round.
- The watch app of version 0.9.0 or earlier is not updated: it has to be removed and the new one installed.
- Installed without a PC, the watch app cannot open by itself when a workout starts: Wear OS 4 and later let only `adb` allow it. It vibrates and shows a
  notification to tap instead, and says so in its settings.
- Losing the release key no longer stops the updates of those who use the Play Store: Google can accept a new upload key.
- Publishing for everybody needs more: a closed test with 12 people for 14 days, and the forms in `docs/releasing.md`.
