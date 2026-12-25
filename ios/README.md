# ios

iPhone app and Apple Watch app, in Swift and SwiftUI, without third-party code ([ADR 0022](../docs/adr/0022-iphone-and-apple-watch.md)).
They do what the Android and Wear OS apps do: the web app on the phone, the workout on the wrist with
the heart rate, the treadmill that records itself, Apple Health copied to your server. What differs is in
[`docs/ios.md`](../docs/ios.md). *[Italiano](README.it.md)*

| Folder | Content |
| --- | --- |
| `Core/` | Package `LiftTrackerCore`: rules and state machines, no screens, tested on Linux too |
| `App/` | iPhone app, iOS 17 or later |
| `Watch/` | Apple Watch app, watchOS 10 or later, inside the iPhone app |
| `Shared/` | Colours, fonts and system helpers of both |
| `scripts/` | Unsigned package, screenshots, server with invented data |

**Status:** built and tested by GitHub Actions and in the simulator. **Not yet tried on a real iPhone, Apple Watch or treadmill.**

## You do not need a Mac, nor the paid developer programme

GitHub Actions builds an **unsigned** package (`.ipa`). You sign it at home with your own free Apple Account and
install it over USB. Limits set by Apple for free accounts:

- the signature lasts **7 days**, then the app does not open until it is signed again (data stays, do not delete the app);
- 3 apps per device, 10 new app identifiers a week (this app uses 2: phone and watch).

Never put your Apple Account, its password or a certificate in this repository or in GitHub Actions. A
second Apple Account, used only for signing, is a sensible choice.

## Install from Windows

1. **Package.** On GitHub open *Actions → iOS*, choose the latest green run and download the artifact `liftTracker-ipa` (you must be signed
   in to GitHub). Extract the zip: inside is `liftTracker-<version>-unsigned.ipa`.
2. **Apple driver.** Install Apple Devices from the Microsoft Store (PowerShell: `winget install --id 9NP83LWLPZ9K --source msstore`). Connect the iPhone with
   the cable, unlock it and tap *Trust*.
3. **Signing program.** Any program that signs and installs an `.ipa` with a free account should do for the phone. For
   the watch it must also sign and install the watch app in the package; [WatchBridge](https://github.com/AdminZachary/WatchBridge) is a
   free one for Windows that does (independent project, still young).
4. **Developer Mode.** On the iPhone: *Settings → Privacy & Security → Developer Mode*, on, restart, confirm. On the watch the same menu
   appears after the computer has asked for it (WatchBridge has a step for that).
5. **Sign and install** the `.ipa` with your Apple Account and the code that Apple sends.
6. **Trust.** On the iPhone: *Settings → General → VPN & Device Management*, tap your account, *Trust*. The first time it needs the internet.
7. **Server.** Open liftTracker, enter the address of your server, for example `http://192.168.1.10:8000`, and the token
   (made as in the [backend guide](../backend/README.md)). Allow the local network, notifications and Health when asked.
8. **Check.** In the settings of the app open *Check the installation*: it shows until when the signature is valid and what is missing.

### Renew every week

Before the 7 days are over sign and install the same `.ipa` again, over the app that is there, **without deleting it**: the data stays. The
automatic renewal of WatchBridge (0.1.9) covers iPhone-only apps, not those with a watch app like this one, so it is done by hand.

### Heart rate and Apple Health

They need the HealthKit capability **in the signature**, not only in the package. Apple's table includes it for free
accounts, but not every signing program asks for it. Without it everything else works: sets, rest, treadmill.
*Check the installation* tells which case you are in. At the time of writing WatchBridge does not request it.

## Build it yourself

On a Mac with Xcode 26 and [XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`):

```bash
ios/scripts/build-ipa.sh 0.1.0 1   # ios/build/liftTracker-0.1.0-unsigned.ipa
ios/scripts/screenshots.sh         # every screen, in ios/build/screens
cd ios && xcodegen                 # LiftTracker.xcodeproj, to open in Xcode
```

The rules alone, from Windows with [Docker Desktop](https://www.docker.com/products/docker-desktop/), in the root of the repository (PowerShell):

```powershell
docker run --rm -v "${PWD}:/src" -w /src/ios/Core swift:6.2 swift test
```

With the argument `-demo <name>` the app shows one screen with invented data (`ios/App/Demo`, `ios/Watch/Demo`): the
screenshots use it.
