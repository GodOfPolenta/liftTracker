# iPhone and Apple Watch apps

Contract version: **0.14** · Status: draft

What the apps in `ios/` do in their own way (ADR 0022). For everything not said here the documents of the other
apps hold: `app-host.md`, `watch-protocol.md`, `treadmill.md`, `cardio-machines.md`, `test-mode.md`, `design.md`.

## Parts

| Part | Content |
| --- | --- |
| `ios/Core` | Swift package `LiftTrackerCore`: rules and state machines, Foundation only, tested on Linux and macOS |
| `ios/App` | iPhone app, iOS 17 or later, `io.github.lifttracker.ios` |
| `ios/Watch` | Watch app inside it, watchOS 10 or later, `io.github.lifttracker.ios.watchkitapp` |

A signing tool may change the identifiers, so no code relies on their value.

## Web app in the iPhone app

- The page finds the same `window.LiftTrackerHost`. An injected script makes it and sends each call to the message
  handler `lifttrackerHost` as JSON `{"m": method, "a": [arguments]}`. Those messages have no answer the page can wait for, so what it may ask
  (`token`, `treadmillTake`, `treadmillRecording`, `copyRead`) is in the script already when the page begins to load. The app changes the two of
  the treadmill in the open page before it calls `LiftTrackerTreadmill.changed()`. When the page takes a result, `treadmillTaken` with
  that result tells the app, which offers it until then.
- The page never waits for the app. Until 0.7 it did, with `window.prompt`, and on the iOS 27 simulator the question sometimes did not reach
  the app: the page then stood still for good.
- Only the main frame of the configured server is heard, and only there are the values given. A `window.prompt` gets `null`.
- The page inside the app (ADR 0029) is at `lifttracker-app://local/`, answered from the app's files. That exact origin counts as
  the configured server while "only this phone" is chosen. `saveFile` opens the system's page to export a file; the
  copy of `copyKeep` is in Application Support, so it is part of the phone's own backup. The address and token of a server are not.
- `http` works for addresses of the local network. Calls of the app itself (uploads) make iOS ask for the local
  network permission.
- **Server out of reach.** WebKit gives a page in an app no service worker, so the app keeps one copy of the server's page: after
  each load from the server it downloads the page again when its script has another name, and puts script, style and the pictures of `assets/`
  into one file. No personal data are in it: those are in the page's own storage. When the server gives no page within 4 s, fails or answers
  `5xx`, the app shows the copy **under the server's address**, so the page finds its data, and sends to the server when it answers.
  The copy has the same Content Security Policy as the server's, except that its own script and style are allowed by a nonce. Exercise icons and animations are not in it:
  without the server only those WebKit still has are shown.
- iOS suspends the page in the background. What the page has to receive (watch messages, treadmill result) is kept and
  handed over when the app is in the foreground again; the watch and the treadmill recording do not need the page.

## Connecting

The server screen takes the address and a pairing code (`api.md`, "Access"; ADR 0024), which the app trades for its own token,
or an `lt_` token as before. The QR code and the link of an invitation open the page of the server in the browser, which offers the app through `lifttracker://pair`
(`api.md`, "QR code and link"). Without the app installed iOS opens nothing, so the page also shows address and code, to type in the app.

## Rest

At `restStart` the app schedules a local notification with sound for the end of the rest, also shown with the app open.
`restStop` or a new rest removes it.

A notification of iOS cannot count, so the countdown and the bar of `app-host.md` are a **Live Activity** (extension `Widgets/`),
on the Lock Screen, in the notifications and in the Dynamic Island, where the bar is a ring:

- The system itself moves the time and the bar, also with the app suspended. At the end it shows "Rest over" until the next
  rest, `restStop` or the app opened again.
- iOS lets an app start one only while it is in front, and change one at any time. A rest begun from the watch with the phone locked
  therefore updates the one of the rest before; without one, only the end notification comes.
- It can be turned off in the settings of the app in iOS; everything else works the same.

With the watch option on and the watch app reachable at `restStart`, the watch tells the end of the rest: the
notification is then `passive` and without sound (a passive one does not alert on the watch). With the app in
front the phone still rings, with a sound the app plays itself.

There is no `restBeep` here, so the page does not offer the beep: iOS lets a notification sound on silent only with a permission
Apple gives to few apps (critical alerts).

## Workout on the watch

Messages are those of `watch-protocol.md`, unchanged JSON, carried by WatchConnectivity instead of Bluetooth.

| Direction | Keys | How |
| --- | --- | --- |
| Phone → watch | `snapshot`: zlib-compressed JSON (Data), `v`: number that only grows (Unix ms) | Application context at every change, and an interactive message as well when the watch app is reachable. The watch ignores a `v` not above the last one |
| Phone → watch | `routines`: the routines ready to start, zlib-compressed JSON | In the same application context as the snapshot, which always holds the latest of both, and an interactive message as well when the watch app is reachable and the list is small enough. The watch ignores a list made before the one it has |
| Watch → phone | `events` and `heart`: the two messages, zlib-compressed | Interactive message when the phone is reachable, which also wakes the phone app. Events are always in the application context too, because a phone app woken without its page may be closed again before it is opened; heart messages only when the phone is not reachable |
| Watch → phone | `live`: the live value, not compressed | Interactive message only, dropped when not reachable |

- "Connected" means reachable. The rules for storing, repeating and acknowledging do not change; the watch sends its queue
  when the phone becomes reachable, not on a subscription.
- The option "Use the watch during workouts" is **on** by default: WatchConnectivity costs nothing without a workout.
- **Starting and finishing on the watch** ([ADR 0041](adr/0041-start-on-the-watch.md)) as on Wear OS, also without the
  phone. The list arrives by itself once the phone app has prepared it, even with the watch app closed. A workout goes to the phone app when it is reachable
  or woken by the message; its page makes the real workout the next time it is in front.
- **Going back** is the swipe to the right, or the arrow at the top left among the routines. During a workout the swipe
  asks whether to finish it.
- **Opening.** With a new workout, unless it was started on the watch, the phone asks HealthKit to start the watch app (`startWatchApp`). It opens the
  workout screen, and the switch "Open with the workout" of the watch app is not needed. A workout counts as
  opened only once that succeeded; after a failure it is tried again when the watch app becomes installed or the
  connection is set up.
- **Ending from the phone.** Turning the option off, removing the server or configuring one of another origin
  during a workout sends the last snapshot with `workout: null` (new `v`, same acknowledgements), so the watch
  stops showing and measuring it.
- **Workout session.** While a workout is shown the watch app runs an `HKWorkoutSession` (traditional
  strength training, indoor). It keeps the app running with the wrist down and gives the heart rate. The 5 s windows are as
  in `watch-protocol.md`, each reading at the time it was measured.
- When the workout ends the session is saved in Apple Health if it lasted 5 minutes or more, otherwise thrown away.
  Abandoned (3 h without phone and taps): thrown away.
- Without HealthKit or its permission the sets work the same. There is no session then, so the watch schedules a
  local notification for the end of a rest or of the goal in time of a timed or cardio set. It asks for the notification
  permission only once Health is unavailable, refused or failed, never while Health is still undecided.
- **Cardio** (`watch-protocol.md`, "Cardio") as on Wear OS. The ring goes all around the display and starts at the middle of the top. The time stands
  after a distance on the same line, for want of room. The phone app adds `distance_m` to the snapshot, as the Android app does.
- **Speed of the pushes** (`push-speed.md`): measured as on Wear OS, from the accelerometer of Core Motion, while a set with
  `speed` is due. Only while the workout session runs: without it watchOS suspends the app with the wrist down. So without
  the Health permission nothing is measured.
- **Next exercise, list of the workout and rest** (`watch-protocol.md`, "Next exercise and list of the workout", and `design.md`) as on Wear OS. The arrow at
  the top left closes the list too. The icons are in the watch app, made from those of the web app when the project is generated (`scripts/page.sh`): JPEG of 192 pixels on the light ground, because watchOS does not read WebP.
- "More" on the watch holds the test mode, the heart rate permission and the version: no switch to open with the workout, no
  sensor and no heart rate strap, which are only in the Wear OS app.

## Treadmill and other cardio machines

`treadmill.md` and `cardio-machines.md` hold as they are. Differences:

- The search shows every Bluetooth device, those that say they are a cardio machine first, since some do not. A machine connected without a
  search is taken for the kind it was the last time.
- CoreBluetooth in the background keeps a recording going with the display off. The app does not restart by itself if the system or the user closes it: the
  session up to then is lost, as for any app closed by the user. A draft written every 30 s covers it: at the next start it is offered to
  save like any finished session, with the times it has.
- "Heart rate source" `watch` is the live value of the Apple Watch.
- The warning about a belt not seen still is a notification with sound, repeated 3 times at 10 s, and a full-width warning on the screen.
  With the app in front the treadmill screen is shown, and without the notification permission the app plays
  the sound and vibrates itself.
- iOS suspends the app's timers in the background: while the session is ending or the belt is being stopped the
  app holds a background task, and with the stop it already schedules that notification for 25 s later, taken
  back when the belt is seen still.
- The start countdown is also cancelled when the app becomes inactive.

## Apple Health

Read with the user's permission and uploaded like Health Connect data (`api.md`, `POST /api/v1/health/records`): same types,
units and batches. Workouts and samples written by this app itself are left out. HealthKit never says that reading
was refused: the screen shows what arrived, not what is allowed.

- HealthKit has one sample per sleep stage: samples of the same source less than 1 h apart become one `sleep` record with
  its stages. Time in bed is left out.
- Heart rate variability is not sent: Apple measures SDNN, the server knows RMSSD, and the two cannot be compared.

## Test mode

As in `test-mode.md`, `motion` files included, without the pages used for testing, which exist only on Android. Files are in the app's Documents folder `test-log`. The watch hands its files to the phone
(`transferFile`) when a workout ends, so that "Share" on the phone holds both. A file that has grown since is
sent again and takes the place of the earlier copy. An `error` line (`where`, `message`) is written on both devices for what
failed in HealthKit, WatchConnectivity, CoreBluetooth and the web view.

"Check the installation" in the phone's settings shows in one place whether the signed app has what it needs: signature valid until (read
from the embedded profile, which TestFlight and the App Store take out: there Apple signs), Apple Health in the signature of phone and watch, watch app installed, last heart rate received,
server reachable.

## Change log

| Version | Change |
| --- | --- |
| 0.1 | First version |
| 0.2 | Connecting with a pairing code |
| 0.3 | Every cardio machine of `cardio-machines.md` |
| 0.4 | The page inside the app, without a server |
| 0.5 | Speed of the pushes on the watch, `motion` files |
| 0.6 | Installation with TestFlight |
| 0.7 | The server's page opens also when the server is out of reach |
| 0.8 | The page no longer waits for the app: messages in place of `window.prompt` |
| 0.9 | Links `lifttracker://routine/…` and `shareText` |
| 0.10 | Starting and finishing a workout on the watch: `routines` |
| 0.11 | Cardio on the watch: `distance_m` in the snapshot, `started_ms` in `treadmillRecording` |
| 0.12 | Links `lifttracker://pair` |
| 0.13 | Links `lifttracker://join/…`; the first page starts from the invitation |
| 0.14 | Next exercise, list of the workout and rest with the values to do on the watch |
| 0.15 | The icon of a new exercise, large for a moment, on the watch |
