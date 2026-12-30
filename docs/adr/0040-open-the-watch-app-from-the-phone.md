# 0040. The phone opens the watch app, through Google Play services

Date: 2026-12-30 · Status: Accepted, to be tried on a real watch

## Context

When a workout starts on the phone, the watch should show it without being touched (ADR 0017). An app in the background may open a screen only with
"Display over other apps", and from Wear OS 4 on a watch has no page to allow it: only `adb` from a PC can. Now that testers install the app from the
Play Store (ADR 0035), nearly nobody will do that.

## Considered

| Option | Why not, or why |
| --- | --- |
| A notification to tap | Works everywhere and is what Google advises, but the wrist has to be touched at every workout. It stays as the second choice |
| Full screen notification | From Android 14 Google Play allows it by itself only to alarm and calling apps |
| **`RemoteActivityHelper` on the phone** | Asks the system of the watch to open a page of our app; no permission. It needs the proprietary client library of Google Play services |

## Decision

- **The phone app asks the watch to open** `lifttracker://watch/workout`, once per workout, if the option for the watch is on. It asks only the watches
  that have our app, which tell so with a capability.
- **An exception to ADR 0010, 0013 and 0017**, decided by the maintainer: `play-services-wearable` is not free software. It is only in the phone app, in
  one file (`WatchOpener.kt`), and only for this. The workout, the sets and the heart rate go on over our own Bluetooth messages.
- Without Google Play services, or if the request fails, everything works as before: the notification, or the opening allowed with `adb`.

## Consequences

- Phone and watch app must have the same id and the same signature to find each other: both from the Play Store, or both from GitHub.
- Whether the watch opens with its display off, and how fast, can be seen only on a real watch. The test mode writes `open_watch` on the phone and
  `opening` on the watch.
- A build with free software only has to leave out `WatchOpener.kt` and the two libraries.
