# 0022. Native apps for iPhone and Apple Watch, installed without a paid account

Date: 2026-12-25 · Status: Accepted, signing extended by [0034](0034-testflight.md) · Amends [0002](0002-monorepo-and-languages.md) and point 6 of [0015](0015-one-hub-web-logger-native-android-collector.md)

## Context

ADR 0015 built nothing native for iOS: a browser page on an iPhone cannot reach a treadmill, Apple Health,
the watch or a locked screen, and an app of our own seemed to need a paid developer membership. The membership
stays out of the question. But the app is used at home, next to the server and a PC, and a free Apple Account can
sign an app for 7 days. The supported way to do that is Xcode on a Mac. Tools that sign without it exist, but they use
Apple's services in ways the Xcode agreement does not provide for. Apple's table of capabilities lists HealthKit and background modes for free accounts, on iOS and watchOS.

## Decision

- **An iPhone app like the Android one**: the web app in a web view with the same host object (`app-host.md`),
  plus rest alerts, treadmill, Apple Health and the link with the watch. No second logger.
- **An Apple Watch app like the Wear OS one**: same messages and rules (`watch-protocol.md`), other transport,
  because watchOS cannot be a Bluetooth peripheral.
- **Swift and SwiftUI, no third-party code.** The rules that do not touch the system live in the Swift package
  `ios/Core`, a port of `:core` and of the pure parts of `:app` and `:wear`, with the same tests. It
  builds on Linux too. Kotlin Multiplatform was considered: `:core` uses `java.time` and streams, and turning working code
  over for a second platform costs more than porting about 3000 lines guarded by tests.
- **Built on GitHub's Mac runners, never signed there.** The build proves that the code compiles and gives
  an unsigned `.ipa`; who installs the app builds and signs it at home, in Xcode, with their own free account. No Apple Account, certificate or profile ever enters CI or this repository.
- **One app extension less.** Every extension needs its own identifier (10 a week) and is one more thing a signing
  tool can break, so there are no widgets and no Live Activity.
  *Amended 2026-12-26:* one extension, for the Live Activity of the rest (`docs/ios.md`). The app is signed in Xcode, not by
  third-party tools, and a free account has room for one more identifier. Nothing else depends on it.

## Consequences

- The app stops opening 7 days after it was signed, until it is signed again. Its data stay, and training data are on the server.
- Installing needs a Mac, own or borrowed, about once a week. Without one, the web app in the browser remains the way.
- A capability can be missing from the signed app. Everything that needs HealthKit has to cope without it.
- Not carried over from Android: ESP32 sensors, native logging screens and profiles, the watch as a
  heart rate strap, and the raw data screen of the treadmill.
- *Amended 2026-12-27:* the speed of the pushes (`docs/push-speed.md`) was left out at first and is now measured on the Apple Watch too.
- A rule changed in Kotlin has to change in Swift in the same PR, with its test.
