# garmin

Workout in progress on a Garmin watch, with the Android app or, on an iPhone, with a server: the set, load, reps and the rest, one key to confirm, heart rate stored with the
workout. The watch also keeps your routines: it starts and finishes a workout by itself, with or without the phone. Written in Monkey C for Connect IQ 3.2 or later. How it talks to the phone is in [`docs/garmin.md`](../docs/garmin.md), why this way in
[ADR 0033](../docs/adr/0033-garmin-watches-through-a-local-address.md) and [ADR 0036](../docs/adr/0036-garmin-watches-with-an-iphone.md), and for the routines [ADR 0043](../docs/adr/0043-routines-on-garmin-watches.md). *[Italiano](README.it.md)*

**Status:** on trial, and it may be dropped. Its logic is tested here. **Never tried on a real watch.**

| Folder | Content |
| --- | --- |
| `source/` | The app: `Core.mc` rules, `Session.mc` state, `Routines.mc` the routines kept, `Link.mc` requests, `App.mc`, `WorkoutView.mc` screen, `WorkoutDelegate.mc` keys and taps |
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

## Install

Connect the watch to the PC with its cable. In File Explorer open it and copy the `.prg` file into `GARMIN\Apps`. Unplug the cable.

An update is a new file copied over the old one.

## Connect with the Android app

1. On the phone there must be Garmin Connect, connected to the watch, and liftTracker. In the settings of liftTracker, *Watch*, turn on
   **Use a Garmin watch**.
2. Open liftTracker on the watch, from the list of activities and apps. The first time it asks which phone you have: press UP for **Android**. Then it shows a code of four digits: check that the phone shows the same one and tap **Connect**. Once only.

## Connect with an iPhone

It needs liftTracker with a server whose address starts with `https`, and that the phone reaches from the gym. Once only:

1. On the iPhone, in liftTracker open *Settings, Devices*, tap **Connect a Garmin watch** and then **Copy the line**.
2. On the watch open liftTracker and press START on **iPhone**. If it is not there, hold UP: it is in the menu.
3. On the iPhone tap the notification of Garmin Connect and paste the line on the page that opens.

Garmin Connect must stay open, at least in the background. With the iPhone locked the sets stay on the watch's screen and in the server, and enter the workout when
liftTracker is opened again. If the watch asks to be connected again, repeat the three steps.

## Use it

Open the app on the watch: it cannot open by itself. There are two ways to start:

- **On the watch.** It shows the next routine; UP and DOWN go to the others, START starts it. The routines arrive by themselves the first time the app is open on both the watch and the phone. After that the
  phone can stay away.
- **On the phone,** as always: the watch shows the workout in progress.

To finish, press START on **Finish** when every set is done, or hold UP and choose **Finish the workout**. Without the phone nearby the workout stays on the watch: it reaches the phone the next time liftTracker is open on both.

| Key | What it does |
| --- | --- |
| START | What the button at the bottom says: confirm the set, "Undo" for a few seconds after it, start and stop a timed set or cardio |
| UP, DOWN | Change the number in the frame. In the list of the exercises they scroll it. Without a workout, the routine before or after |
| BACK | Choose the other number, load or reps. In the list of the exercises it goes back to the set. Without a workout it goes back or closes the app |
| Hold UP | Menu: undo the last set, see the exercises of the workout, finish it, connect, close the app |

On a touch screen the same can be done with taps. Without the phone the sets stay on the watch and are sent later.

## Test

With [Node.js](https://nodejs.org/) 22 or later (`winget install OpenJS.NodeJS.LTS`), in `test`:

```powershell
npm ci
npm test          # the app's logic, on a watch made of JavaScript
npm run screens   # draws every screen; open screens\index.html
npm run phone     # a pretend phone with two routines, for Garmin's simulator
```

The tests turn the Monkey C sources into JavaScript. They check rules and layout, not Garmin's own system: that needs the simulator and a watch.
