# android

Kotlin + Jetpack Compose app, single multi-module Gradle project:

| Module | Content |
| --- | --- |
| `:core` | Pure Kotlin (no Android): data model, algorithms (rep detection, VBT, set detection), BLE protocol parsing. Tested on the JVM. |
| `:app` | Phone / tablet app: Compose UI, Room database, BLE (Kable), foreground service for the workout and the rest timer. |
| `:wear` | Wear OS app (later phase). |

**Status:** not started. Build instructions from Windows (Android Studio) will be added
with the Gradle skeleton.
