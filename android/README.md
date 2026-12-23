# android

Kotlin + Jetpack Compose app, single multi-module Gradle project:

| Module | Content |
| --- | --- |
| `:core` | Pure Kotlin (no Android): data model, validation, ids, FTMS, sensor and watch protocol codecs; later the algorithm. Tested on the JVM. |
| `:app` | Phone / tablet app: Compose UI, Room database, manual dependency injection (`AppContainer`). |
| `:wear` | Wear OS app: the workout on the wrist (ADR 0017), the liftTracker BLE sensor (ADR 0013) and a heart rate strap. |

**Status:** project skeleton, the full database schema of `docs/data-model.md`, a
profile screen, a treadmill (FTMS) test screen and the watch sensor app. Workouts and
routines come next.

## Install the APK (no build needed)

Signed APKs will be attached to every [GitHub Release](https://github.com/GodOfPolenta/liftTracker/releases). Until the first
release, each CI run of a pull request publishes a debug APK as the `android-build`
artifact.

## Install the watch app (Wear OS 4 or later)

The watch app is installed from a PC with `adb`, over Wi-Fi (PowerShell):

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
6. Turn Wireless debugging off again to save battery.

The watch app adds three entries to the app list:

- **liftTracker**: the workout in progress on the phone, to confirm sets from the wrist
  (see below);
- **Sensor**: tap **Start sensor** and allow nearby devices and notifications. The phone
  then finds the watch like any liftTracker sensor;
- **HR strap**: broadcasts the heart rate like a Bluetooth chest strap.

## Health data (Health Connect, optional)

With a server configured (More → Server), the app can copy what other apps and devices
store in [Health Connect](https://developer.android.com/health-and-fitness/health-connect)
to your own server, read only:

- body mass, lean, bone and body water mass, body fat, height;
- heart rate, resting heart rate, heart rate variability, VO₂ max;
- sleep with its stages, steps, active and total energy;
- activities (type, title and, when the recording app wrote them, energy, steps, distance
  and elevation gain). Routes are not read.
- distance and elevation gain are read only as totals of an activity.

To enable it: on Android 13 or older install **Health Connect** from the Play Store (it is
part of the system from Android 14), check that your watch or scale app writes to it, then
in liftTracker open **More → Health data**, tap **Grant permissions** and **Sync now**.
You can allow only some data types. The first sync sends the last 30 days; later ones only
the changes, including deletions. The app also syncs when it is opened, at most once every
6 hours; it never reads in the background.

## Workout tab and rest notification

With a server configured (More → Server) the app opens on the **Workout** tab, which shows
the web app served by that server (contract: [`docs/app-host.md`](../docs/app-host.md)).
The token typed in the app signs the page in. Links to other sites open in the browser. If
the server cannot be reached, tap **Retry**. Without a server the tab only offers the
server settings; the other tabs work as before.

While a rest is running a silent notification counts down with the next exercise and set.
At the end a **Rest over** notification plays the notification sound and vibrates, also with
the screen off. Allow notifications when asked (Android 13 and later): without them the app
gives no signal in the background. Sound and vibration can be changed per channel in the
phone's notification settings.

## Log sets from the watch (optional)

The workout of the **Workout** tab can be followed and ticked off on a Wear OS watch
(contract: [`docs/watch-protocol.md`](../docs/watch-protocol.md)). It needs a server, the
watch app and Bluetooth on both; no pairing is needed for it.

1. On the phone open **More** and turn on **Use the watch during workouts**; allow nearby
   devices (location on Android 11 or older).
2. On the watch open **liftTracker** and allow nearby devices, notifications and, if you
   want the heart rate, body sensors (heart rate). Everything else works without it.
3. Start a workout on the phone. The watch shows the set to do: turn the crown or bezel to
   change the selected number (tap the other one to select it), then tap the check mark.
   For a few seconds the button undoes the confirmation. The watch vibrates when the rest
   ends.

Sets confirmed with the phone out of range are kept on the watch and sent later. Start and
finish the workout on the phone. The phone remembers the first watch it finds; turn the
option off and on to use another one.

With the permission, the watch measures the heart rate while a workout is in progress,
shows it at the top of the screen and sends it to the workout on the phone; samples not
yet confirmed stay on the watch. This costs battery: the optical sensor stays on and the
watch does not sleep deeply, for at most 4 hours per workout. To stop it, take the
permission away in the watch settings.

## Record a treadmill session

Open **More → Treadmill** with the treadmill switched on and Bluetooth enabled (the
treadmill must offer the standard fitness machine service, FTMS). Tap **Search**, pick the
treadmill, then **Start recording**. The app only reads: start and control the belt from
the treadmill itself. A foreground notification shows the elapsed time and a **Stop**
action, and the recording goes on with the screen off. If the Bluetooth link drops, the
app tries to reconnect for 2 minutes, then ends the session at the last reading.

After **Stop**, choose **Save** or **Discard**. Saved sessions stay on the phone and, with a
server configured (More → Server), are uploaded to it; the ones still waiting are retried
when the Treadmill screen or the app is opened. Deleting one on the phone does not delete
it on the server. Heart rate is recorded only when the treadmill reports it. The previous
test screen is under **Bluetooth test** on the same page.

## Build from Windows

You need about 10 GB of free disk space.

1. Install **Android Studio** (latest stable) from <https://developer.android.com/studio>.
   Accept the defaults: it installs the Android SDK and a Java runtime.
2. Install **Git for Windows** from <https://git-scm.com/download/win> with the default
   options.
3. Open PowerShell and clone the repository:

   ```powershell
   cd $HOME
   git clone https://github.com/GodOfPolenta/liftTracker.git
   ```

4. In Android Studio choose **Open** and select the `liftTracker\android` folder (not the
   repository root). Wait for "Gradle sync" to finish; the first time it downloads the
   dependencies and can take several minutes.
5. Connect the phone with USB debugging enabled (Settings → About phone → tap "Build
   number" seven times → Developer options → USB debugging), select it in the toolbar and
   press **Run**.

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
- Package and application ids: `io.github.lifttracker.app` (phone) and
  `io.github.lifttracker.wear` (watch), fixed: changing them would stop updates of
  installed apps. Debug builds add `.debug`.
