# android

Kotlin + Jetpack Compose app, single multi-module Gradle project:

| Module | Content |
| --- | --- |
| `:core` | Pure Kotlin (no Android): data model, validation, ids, FTMS, sensor and watch protocol codecs; later the algorithm. Tested on the JVM. |
| `:app` | Phone / tablet app: Compose UI, Room database, manual dependency injection (`AppContainer`). |
| `:wear` | Wear OS app: the workout on the wrist (ADR 0017), the liftTracker BLE sensor (ADR 0013) and a heart rate strap. |

**Status:** in use on phone and watch. The app shows the [web app](../web/), of your server or the one it carries, and adds what a
browser cannot do: the rest notification, the watch, treadmill and other cardio machines, Health Connect. What is still on trial
is in the [roadmap](../docs/backlog.md).

## Install the APK (no build needed)

Take `liftTracker-X.Y.Z.apk` from the latest [release](https://github.com/PolentaLabs/liftTracker/releases); the one with `wear` in its
name is for the watch. [Obtainium](https://github.com/ImranR98/Obtainium) keeps it up to date: add the address of this repository and turn on
"Include prereleases". Each CI run of a pull request also publishes a debug APK, as the `android-build` artifact.

For a Garmin watch see [`garmin/`](../garmin/).

## Install the watch app (Wear OS 4 or later)

Invited testers install it from the Play Store, on the watch or from the phone by choosing the watch, with no PC (`docs/releasing.md`).
When a workout starts, the phone opens it on the watch (ADR 0040); if that fails the watch vibrates and shows a notification to tap. Install both apps
from the same place, Play Store or GitHub: otherwise the phone cannot open the one on the watch.

The app of the GitHub releases is installed from a PC with `adb`, over Wi-Fi (PowerShell):

1. Install the Android platform tools: `winget install Google.PlatformTools`, then
   reopen PowerShell.
2. On the watch: Settings → About watch → Software → tap **Software version** repeatedly (about 5–7 times) to
   enable Developer options. Then Settings → Developer options → turn on **ADB
   debugging** and **Wireless debugging**. Watch and PC must be on the same Wi-Fi.
3. In Wireless debugging tap **Pair new device**: the watch shows an address
   `IP:PORT` and a 6-digit code. On the PC: `adb pair IP:PORT` and type the code.
4. Back in Wireless debugging the watch shows another `IP:PORT` (for connecting). On the
   PC: `adb connect IP:PORT`.
5. `adb install -r liftTracker-wear-X.Y.Z.apk` (or the debug APK).
6. Once only, so that the workout opens on the watch even if the phone cannot open it there:
   `adb shell appops set io.github.lifttracker.app SYSTEM_ALERT_WINDOW allow`. Without it the watch may only
   show a notification to tap. (For the debug APK the name ends in `.debug`.) Then open liftTracker on the watch once.
   Some watches also pause apps while the screen is off, and the workout then opens only when it lights up. Taking liftTracker out of the battery saving may help:
   `adb shell dumpsys deviceidle whitelist +io.github.lifttracker.app`.
7. Turn Wireless debugging off again to save battery.

Up to version 0.9.0 the watch app had the id `io.github.lifttracker.wear`, so later ones do not update it: remove it first with
`adb uninstall io.github.lifttracker.wear`, then install the new one and repeat step 6. The recordings of the test mode go away with it.

The watch app adds one entry to the app list, **liftTracker**: the workout in progress on the
phone, to confirm sets from the wrist (see below). When no workout is in progress, **More**
opens its other uses:

- **HR strap**: broadcasts the heart rate like a Bluetooth chest strap;
- **Sensor** (for testing, shown under the **Test mode** switch only while it is on): tap
  **Start sensor** and allow nearby devices and notifications. The phone then finds the watch
  like any liftTracker sensor.

## Pages used for testing

On the phone, turning on **Test mode** (in **More**) also shows two rows under the switch:

- **Movement sensors (test)**: records the raw movements of the watch or of a sensor. The
  sensor line of the phone's own workout pages appears only in test mode too.
- **Cardio machine test**: shows what a machine sends over Bluetooth and lets you try the commands.
  The row is hidden while the app is connected to a machine or recording it.

## Connect the app to your server (optional)

No token has to be typed.

1. In the web app of your server, on a device that is already connected, open **Settings → Devices →
   Connect a device**. It shows a QR code and an 8-character code, valid for 10 minutes.
2. Scan the QR code with the phone's camera, open the page and choose to open the app. Check the
   address the app shows and tap **Connect**.
3. Without the camera: in the app open **More → Server**, type the server address and the code, and
   tap **Save**. On a phone where the app has no profile yet, create one first.

The code field also accepts an `lt_` token, and phones set up with a token keep working.

## Health data (Health Connect, optional)

With a server configured (More → Server), the app can copy what other apps and devices
store in [Health Connect](https://developer.android.com/health-and-fitness/health-connect)
to your own server, read only:

- body mass, body fat;
- heart rate, resting heart rate, heart rate variability, VO₂ max;
- sleep with its stages, steps;
- activities (type, title and, when the recording app wrote them, steps, distance,
  elevation gain and maximum speed). Routes are not read.
- distance, elevation gain and speed are read only as totals of an activity (for speed, only
  the maximum).

To enable it: on Android 13 or older install **Health Connect** from the Play Store (it is
part of the system from Android 14), check that your watch or scale app writes to it, then
in liftTracker open **More → Health data**, tap **Grant permissions** and **Sync now**.
You can allow only some data types. The first sync sends the last 30 days; later ones only
the changes, including deletions. The app also syncs when it is opened, at most once every
6 hours; it never reads in the background.

## Workout tab and rest notification

The **Workout** tab shows the web app (contract: [`docs/app-host.md`](../docs/app-host.md)): that of your server,
or the one inside the app. At the first start choose **I have an invitation, or I have accepted one** (it asks for the server's address and
code) or **Start without an invitation** (only this phone); with a profile
from an older version, **More → Use the new app on this phone** makes the same choice. Workouts logged with the
app's own pages are not moved: once a page is in use they are under **Workouts recorded before**, to share or send.

With only this phone the data stay in the app: save a backup file from the page's settings now and then, since
deleting the app deletes them. To move to a server later, connect it and load the backup file there.

With a server configured (More → Server) the app opens on the **Workout** tab, which shows
the web app served by that server.
The app signs the page in with the token it received when it was connected. Links to other sites open in the browser. If
the server cannot be reached, tap **Retry**. With neither a server nor the choice of this phone, the tab only offers
the server settings; the other tabs work as before.

While a rest is running a silent notification counts down with the next exercise and set.
At the end a **Rest over** notification plays the notification sound and vibrates, also with
the screen off. Allow notifications when asked (Android 13 and later): without them the app
gives no signal in the background. Sound and vibration can be changed per channel in the
phone's notification settings.

For a phone kept on vibrate or silent, the page's Settings, "Gym and rest", can turn on a beep:
two short tones at the volume of the alarms, instead of the notification's sound (off at first).

## Log sets from the watch (optional)

The workout of the **Workout** tab can be followed and ticked off on a Wear OS watch
(contract: [`docs/watch-protocol.md`](../docs/watch-protocol.md)). It needs the web app (a server or only this phone), the
watch app and Bluetooth on both; no pairing is needed for it.

1. On the phone open **More** and turn on **Use the watch during workouts**; allow nearby
   devices (location on Android 11 or older).
2. On the watch open **liftTracker** and allow nearby devices, notifications and, if you
   want the heart rate, body sensors (heart rate). Everything else works without it.
3. Start a workout on the phone. The watch shows the set to do: turn the crown or bezel to
   change the selected number (tap the other one to select it), then tap the check mark.
   For a few seconds the button undoes the confirmation. The watch vibrates when the rest
   ends; on Wear OS it can also beep, on vibrate or silent too (Settings, "Gym and rest").

In squat, bench press and overhead press with a barbell the watch also measures how fast each
rep goes up (rules: [`docs/push-speed.md`](../docs/push-speed.md)). There is nothing to do or to
look at: it appears in the finished workout. It needs at least 3 reps, confirmed on the watch
just after the set. The accelerometer stays on while such a set is due, at most 4 hours per
workout.

Sets confirmed with the phone out of range are kept on the watch and sent later. The phone connects
during a workout, also with the screen off; without one, only while the app is on the screen, searching for at most
a minute after it was opened and with no notification, to send the routines and receive what was done on the watch.
A workout can be started and finished on either. The phone remembers the first watch it finds; turn the
option off and on to use another one.

With the permission, the watch measures the heart rate while a workout is in progress,
shows it at the top of the screen and sends it to the workout on the phone; samples not
yet confirmed stay on the watch. This costs battery: the optical sensor stays on and the
watch does not sleep deeply, for at most 4 hours per workout. To stop it, take the
permission away in the watch settings.

## Record a treadmill session

The rules are in [`docs/treadmill.md`](../docs/treadmill.md). Switch the treadmill and
Bluetooth on (the treadmill must offer the standard fitness machine service, FTMS) and open
**More → Treadmill**. The first time, tap **Search** and pick the treadmill; afterwards the
screen connects to it by itself, and another one can be picked from the list.

- **Start the belt** (belt still, on a treadmill that accepts commands) counts down 5 s, with
  **Cancel**, and starts it at the speed the treadmill chooses. **Record only** and **Start
  recording** record without starting it.
- Recording starts when the belt has moved for 3 s and ends when it has stood still for
  180 s; a session that ends this way waits for **Confirm and save** or **Discard**.
- **Stop and save** (screen or notification), or ticking the set the session was opened for
  (phone or watch, 5 s later unless unticked), stops the belt and saves at once. If the belt is
  not seen still, the phone warns to use the console or the safety key. **End only the
  recording** leaves the belt alone.
- A foreground notification shows the elapsed time, and the recording goes on
  with the screen off. If the Bluetooth link drops, the app tries to reconnect for 2 minutes,
  then ends the session at the last reading.
- Heart rate comes from the watch while a workout is in progress and **Use the watch during
  workouts** is on, else from a Bluetooth heart rate strap (also the watch in strap mode),
  else from the treadmill. The screen says which.
- **Heart rate range**: on a treadmill that accepts a target incline, set the range and the
  highest incline and turn it on during a session. The app changes only the incline; the
  speed stays on the console. It turns itself off if you change the incline on the console.
  **Stop the belt** stops the treadmill. This is a training aid, not a safety system: use the
  treadmill's safety key.
- The range starts at 100–115 beats per minute, with an incline of at most 3 %, the same for everybody. Turning it on without
  ever having changed or confirmed it first asks whether it is right for you.
- Opened from a cardio set of the web app, saving fills in and ticks that set.

Saved sessions stay on the phone and, with a server configured (More → Server), are uploaded
to it; the ones still waiting are retried when the Treadmill screen or the app is opened.
Deleting one on the phone does not delete it on the server.

### Gym test

Do it with the safety key attached, walking slowly, ready to use the console.

1. Open **More → Treadmill**, search and pick the treadmill. Check that **Stop the belt** and
   the **Heart rate range** card appear.
2. Start the belt from the console. Recording starts after a few seconds; compare speed,
   incline and distance with the console.
3. Press **Stop the belt**: the belt must stop. Start it again from the console.
4. Stand with your feet on the side rails. With the belt still and no session waiting, press
   **Start the belt**, press **Cancel** once, then let the countdown finish: note the speed it
   starts with. Press **Stop and save**: the belt slows down, the session is saved and no
   warning follows. Repeat from a set of the workout and tick it on the watch.
5. Start a workout with the watch on, or wear a strap: the heart rate appears with its source.
6. Set the highest incline to 3 % and a range above your current heart rate (its low value
   at most 30 bpm above it), turn it on. After about a minute the incline goes up by 1 % and never passes 3 %.
7. Set the range below your heart rate: the incline goes down.
8. Turn it on again if needed and change the incline on the console: within about half a
   minute after the app's last command it turns off and says why.
9. Lock the phone for a few minutes, then stop the belt and leave it: after 3 minutes the
   session ends by itself. **Confirm and save**.

## Build from Windows

You need about 10 GB of free disk space.

1. Install **Android Studio** (latest stable) from <https://developer.android.com/studio>.
   Accept the defaults: it installs the Android SDK and a Java runtime.
2. Install **Git for Windows** from <https://git-scm.com/download/win> with the default
   options.
3. Open PowerShell and clone the repository:

   ```powershell
   cd $HOME
   git clone https://github.com/PolentaLabs/liftTracker.git
   ```

4. In Android Studio choose **Open** and select the `liftTracker\android` folder (not the
   repository root). Wait for "Gradle sync" to finish; the first time it downloads the
   dependencies and can take several minutes.
5. Connect the phone with USB debugging enabled (Settings → About phone → tap "Build
   number" seven times → Developer options → USB debugging), select it in the toolbar and
   press **Run**.

### The page inside the app

The app carries the web app without a server (ADR 0029). Build it **before** the APK; without it the APK builds
all the same, but only offers the button for an invitation, which connects a server.

1. Install **Node.js** 22 or later: `winget install OpenJS.NodeJS.LTS`, then reopen PowerShell.
2. From the `liftTracker\web` folder:

   ```powershell
   cd $HOME\liftTracker\web
   npm ci
   $env:ANIMATIONS_URL = "https://polentalabs.github.io/liftTracker/animations/"
   npm run build:local
   Remove-Item Env:ANIMATIONS_URL
   ```

The result is `web\dist-local`, which the Android build takes by itself. Build it again after the web app
changes. Another folder can be given with `.\gradlew.bat :app:assembleDebug -PwebDist=C:\path\to\folder`.

From PowerShell, inside `liftTracker\android`:

```powershell
.\gradlew.bat ktlintCheck detekt      # lint
.\gradlew.bat :core:test :app:testDebugUnitTest   # unit tests
.\gradlew.bat :app:assembleDebug      # APK in app\build\outputs\apk\debug\
.\gradlew.bat ktlintFormat            # fix formatting
```

## Conventions

- `:core` must not depend on Android.
- All UI strings in `res/values/strings.xml` (English) and `res/values-it/strings.xml`
  (Italian).
- The Room schema JSON in `app/schemas/` is committed; a schema change bumps the database
  version and adds a tested migration, never a destructive one.
- Application id: `io.github.lifttracker.app` for phone and watch, as Google Play wants, fixed: changing it would stop updates of
  installed apps. Debug builds add `.debug`. The code of the watch app stays in the package `io.github.lifttracker.wear`.
