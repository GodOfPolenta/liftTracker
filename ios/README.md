# ios

iPhone app and Apple Watch app, in Swift and SwiftUI, without third-party code ([ADR 0022](../docs/adr/0022-iphone-and-apple-watch.md)).
They do what the Android and Wear OS apps do: the web app on the phone, with a server or without, the workout on the wrist with
the heart rate and the speed of barbell pushes, the treadmill that records itself, Apple Health copied to your server. What differs is in
[`docs/ios.md`](../docs/ios.md). *[Italiano](README.it.md)*

| Folder | Content |
| --- | --- |
| `Core/` | Package `LiftTrackerCore`: rules and state machines, no screens, tested on Linux too |
| `App/` | iPhone app, iOS 17 or later |
| `Watch/` | Apple Watch app, watchOS 10 or later, inside the iPhone app |
| `Widgets/` | Countdown of the rest on the Lock Screen and in the Dynamic Island |
| `Shared/` | Colours, fonts and system helpers of all |
| `scripts/` | Unsigned package, screenshots, server with invented data |

**Status:** built and tested by GitHub Actions and in the simulator. Used by a few testers on real iPhones and an Apple Watch. **Not yet tried with a treadmill.**

## Install with TestFlight

Who has a place in Apple's developer programme (paid, yearly) can sign the app on GitHub, without a Mac, and give it to others with
[TestFlight](https://developer.apple.com/testflight/): steps in [`docs/releasing.md`](../docs/releasing.md#iphone-and-apple-watch-testflight). Who receives
it installs Apple's app *TestFlight*, opens the invitation and taps *Install*; the watch app comes with it. A version lasts 90 days.

## Install with a free Apple Account

The way Apple provides is Xcode on a Mac, signed in with your Apple Account; the paid developer programme is not needed. Limits of a free account
([Apple's table](https://developer.apple.com/support/compare-memberships/)):

- the signature lasts **7 days**, then the app does not open until it is installed again (over the old one, **without deleting it**: the data stays);
- 3 devices, 3 apps per device, 10 new app identifiers a week (this app uses 3: phone, countdown of the rest, watch).

1. **Xcode.** Install Xcode 26 or later from the App Store, a version that supports the systems of your iPhone and watch, and `brew install xcodegen`.
2. **Page.** The app carries the web app, to be used without a server. Install [Node.js](https://nodejs.org/) 22 or later (`brew install node`), then in the
   folder `web` of the repository run `npm ci` and `ANIMATIONS_URL=https://polentalabs.github.io/liftTracker/animations/ npm run build:local`. Without this step
   the app is built all the same, and only works with a server.
3. **Project.** Open Xcode once and add your Apple Account in *Xcode → Settings → Accounts*. Then, in this folder, run `scripts/setup.sh`: it finds your
   *Personal Team*, gives the apps an identifier of your own, and opens the project ready to be signed. Your values stay in `Local.xcconfig`, outside the repository.
4. **Developer Mode.** Connect the iPhone with the cable and tap *Trust*. On iPhone and watch: *Settings → Privacy & Security → Developer Mode*, on, restart, confirm.
5. **Run** the scheme `LiftTracker` on the iPhone, then `LiftTrackerWatch` on the watch. If the iPhone asks, trust your account in *Settings → General → VPN &
   Device Management*.
6. **Begin.** Open liftTracker and choose *Only this phone*, or *Connect a server*: enter the address of your server, for example `http://192.168.1.10:8000`, and the code that the web app shows in
   *Settings → Devices → Connect a device*. Allow the local network, notifications and Health when asked.
7. **Check.** In the settings of the app open *Check the installation*: it shows until when the signature is valid and what is missing.

GitHub Actions also builds an unsigned package (`.ipa`), which checks that the app builds. There are programs, also for Windows, that sign such a package without
Xcode: they are not made by Apple, and Apple's agreements ask to use its services only through its own tools. Never put your
Apple Account, its password or a certificate in this repository or in GitHub Actions. TestFlight uses a key made for it.

## Build it yourself

On a Mac with Xcode 26 or later and [XcodeGen](https://github.com/yonaskolb/XcodeGen) (`brew install xcodegen`):

```bash
# The web app inside the app, for use without a server (Node.js 22 or later). Again after every change in web/
(cd web && npm ci && ANIMATIONS_URL=https://polentalabs.github.io/liftTracker/animations/ npm run build:local)
ios/scripts/build-ipa.sh 0.1.0 1   # ios/build/liftTracker-0.1.0-unsigned.ipa
ios/scripts/screenshots.sh         # every screen, in ios/build/screens
cd ios && xcodegen                 # LiftTracker.xcodeproj, to open in Xcode
```

XcodeGen takes the page from `web/dist-local` (`scripts/page.sh`), so run it again after building the page. Without the page the app
still builds, and only offers a server.

The rules alone, from Windows with [Docker Desktop](https://www.docker.com/products/docker-desktop/), in the root of the repository (PowerShell):

```powershell
docker run --rm -v "${PWD}:/src" -w /src/ios/Core swift:6.2 swift test
```

With the argument `-demo <name>` the app shows one screen with invented data (`ios/App/Demo`, `ios/Watch/Demo`): the
screenshots use it.
