# 0042. Releases go to Google Play by themselves

Date: 2026-12-30 · Status: On trial

## Context

Each release for the testers on Google Play (ADR 0035) meant downloading the bundles from GitHub, unzipping them and dragging them into two pages of the
Play Console. TestFlight already takes the iPhone app from a workflow (ADR 0034).

## Options

| Option | Why (not) |
| --- | --- |
| A ready-made action or fastlane | One more third party that holds the access to the store, for five calls |
| A key of a Google service account in a GitHub secret | Works, but it never expires and whoever gets it can publish |
| **A short script and Google's trust in this repository** | Workload Identity Federation: Google checks who runs the workflow and gives a pass of 20 minutes. Nothing to keep or renew |

## Decision

- The `Release` workflow calls `google-play.yml` after the GitHub release, only where the two variables are set: copies of the project are not affected.
- `tools/src/lifttracker_tools/google_play.py` sends phone and watch in one edit, so both go out or neither.
- The internal test, and since 2027-01-01 the closed tests already started by hand. Never production: the service account may release to testing tracks, not to everybody.
- If Google accepts only drafts because it has not reviewed the app yet, a draft is uploaded and the run says so.
- A review in progress starts again with the new version in it: closed tests are reviewed at every release, so stopping would block the next one
  (until 2027-01-01 the workflow stopped).
- Google refuses to keep the changes saved in the Play Console out of a release (`changesNotSentForReview`), so they go to review with it. For this
  reason the upload starts only when whoever runs the workflow ticks a box that says so (since 2026-12-31).

## Consequences

- A release reaches the testers without anybody looking at it in the Play Console first.
- The setup is done once by the owner of the account; the steps are in `docs/releasing.md`.
