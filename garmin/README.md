# garmin

Workout in progress on a Garmin watch, for people who use the Android app: the set, load, reps and the rest, one key to confirm, heart rate stored with the
workout. Written in Monkey C for Connect IQ 3.2 or later. How it talks to the phone is in [`docs/garmin.md`](../docs/garmin.md), why this way in
[ADR 0033](../docs/adr/0033-garmin-watches-through-a-local-address.md). *[Italiano](README.it.md)*

**Status:** on trial, and it may be dropped. Its logic is tested here. **Never tried on a real watch.**

| Folder | Content |
| --- | --- |
| `source/` | The app: `Core.mc` rules, `Session.mc` state, `Link.mc` requests, `App.mc`, `WorkoutView.mc` screen, `WorkoutDelegate.mc` keys and taps |
| `resources/`, `resources-ita/` | Words in English and Italian, icon |
| `test/` | Tests that run without Garmin's kit |

## Build it (Windows, PowerShell)

Garmin allows its kit only to those who accept its licence, so there is no ready-made file here.

1. Install Java: `winget install EclipseAdoptium.Temurin.17.JDK`, then reopen PowerShell.
2. Download the [Connect IQ SDK Manager](https://developer.garmin.com/connect-iq/sdk/), unzip and open it, sign in with a Garmin account and accept the licence.
   In *SDK* download the latest one and set it as current; in *Devices* download the model of the watch.
3. In this folder: `powershell -ExecutionPolicy Bypass -File .\build.ps1 fenix7s`. The file is `bin\liftTracker-fenix7s.prg`. Other names are in `manifest.xml`.
   **The file works only on the exact model it is built for**: for example 7S (`fenix7s`) and 7S Pro (`fenix7spro`) need different ones.
4. The first build makes a signing key in `%USERPROFILE%\.lifttracker`. Keep a copy: updates must be signed with the same one. Never put it in the repository.

With `-Simulate` the app also opens in Garmin's simulator.

## Install and connect

1. Connect the watch to the PC with its cable. In File Explorer open it and copy the `.prg` file into `GARMIN\Apps`. Unplug the cable.
2. On the phone there must be Garmin Connect, connected to the watch, and liftTracker. In the settings of liftTracker, *Watch, cardio machines and phone*, turn on
   **Use a Garmin watch**.
3. Open liftTracker on the watch, from the list of activities and apps. It shows a code of four digits: check that the phone shows the same one and tap **Connect**. Once only.

An update is a new file copied over the old one.

## Use it

Start the workout on the phone, then open the app on the watch: it cannot open by itself.

| Key | What it does |
| --- | --- |
| START | What the button at the bottom says: confirm the set, "Undo" for a few seconds after it, start and stop a timed set |
| UP, DOWN | Change the number in the frame |
| BACK | Choose the other number, load or reps. Without a workout it closes the app |
| Hold UP | Menu: undo the last set, close the app |

On a touch screen the same can be done with taps. Without the phone the sets stay on the watch and are sent later.

## Test

With [Node.js](https://nodejs.org/) 22 or later (`winget install OpenJS.NodeJS.LTS`), in `test`:

```powershell
npm ci
npm test          # the app's logic, on a watch made of JavaScript
npm run screens   # draws every screen; open screens\index.html
```

The tests turn the Monkey C sources into JavaScript. They check rules and layout, not Garmin's own system: that needs the simulator and a watch.
