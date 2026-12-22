// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import io.github.lifttracker.app.watch.fitsWatch
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

private const val MAIN_THREAD_WAIT_S = 2L

/**
 * `window.LiftTrackerHost` (docs/app-host.md). Calls arrive on a WebView thread; every method first checks on
 * the main thread that the page shown is one of the configured server, and does nothing otherwise.
 */
class WebAppBridge(
    private val trusted: () -> Boolean,
    private val configuredToken: () -> String,
    private val rest: RestController,
    private val watch: (String) -> Unit,
) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun token(): String {
        val task = FutureTask { if (trusted()) configuredToken() else "" }
        main.post(task)
        return runCatching { task.get(MAIN_THREAD_WAIT_S, TimeUnit.SECONDS) }.getOrDefault("")
    }

    @JavascriptInterface
    fun restStart(
        endEpochMs: Double,
        title: String?,
        text: String?,
    ) {
        main.post { if (trusted()) rest.start(endEpochMs, title.orEmpty(), text.orEmpty()) }
    }

    @JavascriptInterface
    fun watchPublish(json: String?) {
        val snapshot = json?.takeIf(::fitsWatch) ?: return
        main.post { if (trusted()) watch(snapshot) }
    }

    @JavascriptInterface
    fun restStop() {
        main.post { if (trusted()) rest.stop() }
    }
}
