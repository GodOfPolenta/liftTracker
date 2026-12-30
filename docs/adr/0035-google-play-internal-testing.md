# 0035. Android app to testers through Google Play's internal test

Date: 2026-12-29 · Status: Accepted, changed on 2026-12-30 (signature)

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
- **Phone first.** On Google Play a watch app must have the id of its phone app. Changing ours means installing the watch app again, so it is a step of its own.
- **Uploaded by hand** until the account works; then a workflow can do it.

## Consequences

- 25 USD once. The developer's legal name, country and email are to be taken as visible to the testers.
- An app from GitHub must be removed before the one of the Play Store is installed, and the other way round.
- Losing the release key no longer stops the updates of those who use the Play Store: Google can accept a new upload key.
- Publishing for everybody needs more: a closed test with 12 people for 14 days, and the forms in `docs/releasing.md`.
