// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app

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

/** The test mode of `docs/test-mode.md` on this phone. */
fun testMode(
    context: Context,
    version: String,
): TestMode {
    val prefs = context.getSharedPreferences("lifttracker_test", Context.MODE_PRIVATE)
    val stamp = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss", Locale.ROOT)
    val clock =
        TestClock(SystemClock::elapsedRealtimeNanos, System::currentTimeMillis) { LocalDateTime.now().format(stamp) }
    return TestMode(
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
