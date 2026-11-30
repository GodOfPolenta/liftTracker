# android

Kotlin + Jetpack Compose app, single multi-module Gradle project:

| Module | Content |
| --- | --- |
| `:core` | Pure Kotlin (no Android): data model, validation, ids; later algorithms and the BLE protocol. Tested on the JVM. |
| `:app` | Phone / tablet app: Compose UI, Room database, manual dependency injection (`AppContainer`). |
| `:wear` | Wear OS app (later phase). |

**Status:** project skeleton, the full database schema of `docs/data-model.md` and a
profile screen (create, select, delete profiles). Workouts and routines come next.

## Install the APK (no build needed)

Signed APKs will be attached to every [GitHub Release](https://github.com/GodOfPolenta/liftTracker/releases). Until the first
release, each CI run of a pull request publishes a debug APK as the `android-build`
artifact.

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
- Package and application id: `io.github.lifttracker.app` (fixed: changing it would stop
  updates of installed apps).
