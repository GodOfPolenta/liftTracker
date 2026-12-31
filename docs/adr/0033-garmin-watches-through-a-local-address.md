# 0033. Garmin watches through an address inside the phone

Date: 2026-12-28 · Status: Accepted, on trial

## Context

Sets can be confirmed from a Wear OS watch and an Apple Watch. A Garmin watch runs neither app: it needs its own, in Monkey C, for Garmin's
Connect IQ system. Its app can reach a phone in three ways.

| Option | Why not, or why |
| --- | --- |
| Garmin's library for phone apps (Connect IQ Mobile SDK) | Fast, and can ask to open the app on the watch. Proprietary, so not allowed in our apps (ADR 0010) |
| Our Bluetooth service, with the roles swapped | A Garmin can only be the central, our phone app is one too: a second Bluetooth stack on the phone, and few connections at once on the watch |
| **Web requests to `127.0.0.1`, carried by the Garmin Connect app** | Nothing to add to our app but a few lines of HTTP. Garmin Connect is on the phone of whoever has such a watch. Other open source apps use the same way |

## Decision

- The watch app asks the Android app every few seconds at an address inside the phone. Contract: `docs/garmin.md`.
- **The Android app translates** to and from `watch-protocol.md`. The web app, the server and the other watch apps do not change.
- **A key and a question.** Any app on the phone can reach that address, so the watch has a key, and the person allows it once by comparing a code.
- Garmin's name is used only to say which watches it works with, as "Wear OS" is.
- **On trial.** Nobody of the project has such a watch. If it is not used it is removed: `garmin/`, `core/garmin`, `app/garmin`, their
  three hooks (container, settings row, manifest), `docs/garmin.md` and its workflow.

## Consequences

- A change made on the phone reaches the watch within about 5 seconds, not at once. What is confirmed on the watch shows there at once.
- The app is opened by hand on the watch at the start of a workout.
- The compiler and the simulator are Garmin's, with a licence to accept and an account for the watch files. They are not in the repository or
  in CI. CI translates the watch's source to JavaScript and runs the tests on that, which does not prove that it compiles or fits a watch.
- The Android app must keep running as long as the option is on, not only during a workout: frozen in the background it cannot be asked anything
  (seen on Android 14, 2026-12-31). The price is a notification that stays.
- Each model needs its own file, copied over a cable, until the app is in Garmin's store. A beta there is only for the developer's own account.
- Only with the Android app: the iPhone app would need the proprietary library, because it does not run in the background.
