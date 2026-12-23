// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.app.Application
import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.util.Log
import io.github.lifttracker.core.testlog.TestClock
import io.github.lifttracker.core.testlog.TestLog
import io.github.lifttracker.core.testlog.TestMode
import kotlinx.serialization.json.put
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

private const val KEY_ON = "on"
private const val LOGCAT_LIMIT = 1_000

/** The test mode of `docs/test-mode.md`, one for the service and the screens. */
object WearTestMode {
    var mode: TestMode? = null
        private set

    /** Null while the switch is off. */
    val log: TestLog? get() = mode?.log

    fun init(context: Context) {
        val prefs = context.getSharedPreferences("test_mode", Context.MODE_PRIVATE)
        val stamp = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss", Locale.ROOT)
        val clock =
            TestClock(SystemClock::elapsedRealtimeNanos, System::currentTimeMillis) {
                LocalDateTime.now().format(stamp)
            }
        val version =
            context.packageManager
                .getPackageInfo(context.packageName, 0)
                .versionName
                .orEmpty()
        mode =
            TestMode(
                folder = context.getExternalFilesDir("test-log"),
                initiallyOn = prefs.getBoolean(KEY_ON, false),
                remember = { prefs.edit().putBoolean(KEY_ON, it).apply() },
            ) { folder ->
                TestLog(folder, clock, { Log.i("lifttracker-test", it.take(LOGCAT_LIMIT)) }).apply {
                    event("start") {
                        put("version", version)
                        put("device", Build.MODEL)
                        put("sdk", Build.VERSION.SDK_INT)
                    }
                }
            }
    }
}

class WearApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        WearTestMode.init(this)
    }
}
