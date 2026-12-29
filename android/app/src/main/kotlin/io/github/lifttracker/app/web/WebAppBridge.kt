// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import io.github.lifttracker.app.treadmill.SetRef
import io.github.lifttracker.app.treadmill.setRef
import io.github.lifttracker.app.watch.fitsWatch
import io.github.lifttracker.core.ftms.MachineKind
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

private const val MAIN_THREAD_WAIT_S = 2L

/** What the cardio machine methods of the page do; called on the main thread. */
class TreadmillBridge(
    val open: (SetRef, MachineKind) -> Unit,
    val take: () -> String,
    /** The set of the running session as JSON, or an empty string. */
    val recording: () -> String,
    val done: (SetRef) -> Unit,
    val undone: (SetRef) -> Unit,
)

/** What the page says about the app's own frame; called on the main thread. */
class FrameBridge(
    val ownTabs: () -> Unit,
    val settingsOpen: () -> Unit,
    val settingsShow: (String?) -> Unit,
    val serverOpen: () -> Unit,
    val units: (String?) -> Unit,
    val unsent: (Int) -> Unit,
)

/** The second copy of the data, only for the page inside the app. */
class CopyBridge(
    /** Whether the app carries the page shown; called on the main thread. */
    val inApp: () -> Boolean,
    val store: PageCopy,
)

/**
 * `window.LiftTrackerHost` (docs/app-host.md). Calls arrive on a WebView thread; every method first checks on
 * the main thread that the page shown is one of the configured server, and does nothing otherwise.
 */
@Suppress("TooManyFunctions")
class WebAppBridge(
    private val trusted: () -> Boolean,
    private val configuredToken: () -> String,
    private val rest: RestController,
    private val watch: (String) -> Unit,
    private val treadmill: TreadmillBridge,
    private val frame: FrameBridge,
    private val save: (name: String?, json: String) -> Unit,
    private val copy: CopyBridge,
    private val speech: (language: String?) -> Unit,
    private val hasCamera: () -> Boolean,
) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun token(): String = ask(configuredToken)

    /** Runs [answer] on the main thread; "" for a page that is not the server's. */
    private fun ask(answer: () -> String): String {
        val task = FutureTask { if (trusted()) answer() else "" }
        main.post(task)
        return runCatching { task.get(MAIN_THREAD_WAIT_S, TimeUnit.SECONDS) }
            // Not run late: what it would take must not be lost.
            .onFailure { task.cancel(false) }
            .getOrDefault("")
    }

    @JavascriptInterface
    fun treadmillOpen(
        workoutId: String?,
        setId: String?,
    ) = machineOpen(workoutId, setId, MachineKind.TREADMILL.wire)

    /** An unknown kind is ignored. */
    @JavascriptInterface
    fun machineOpen(
        workoutId: String?,
        setId: String?,
        kind: String?,
    ) {
        val ref = setRef(workoutId, setId) ?: return
        val machine = kind?.let(MachineKind::of) ?: return
        main.post { if (trusted()) treadmill.open(ref, machine) }
    }

    @JavascriptInterface
    fun treadmillTake(): String = ask { treadmill.take() }

    @JavascriptInterface
    fun treadmillRecording(): String = ask { treadmill.recording() }

    @JavascriptInterface
    fun treadmillDone(
        workoutId: String?,
        setId: String?,
    ) {
        val ref = setRef(workoutId, setId) ?: return
        main.post { if (trusted()) treadmill.done(ref) }
    }

    @JavascriptInterface
    fun treadmillUndone(
        workoutId: String?,
        setId: String?,
    ) {
        val ref = setRef(workoutId, setId) ?: return
        main.post { if (trusted()) treadmill.undone(ref) }
    }

    @JavascriptInterface
    fun restSince(startEpochMs: Double) {
        main.post { if (trusted()) rest.since(startEpochMs) }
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
    fun ownTabs() {
        main.post { if (trusted()) frame.ownTabs() }
    }

    @JavascriptInterface
    fun units(system: String?) {
        main.post { if (trusted()) frame.units(system) }
    }

    @JavascriptInterface
    fun unsent(count: Int) {
        main.post { if (trusted()) frame.unsent(count) }
    }

    @JavascriptInterface
    fun settingsOpen() {
        main.post { if (trusted()) frame.settingsOpen() }
    }

    @JavascriptInterface
    fun settingsSubjects(): String = ask { SettingsSubject.ids }

    @JavascriptInterface
    fun settingsShow(subject: String?) {
        main.post { if (trusted()) frame.settingsShow(subject) }
    }

    @JavascriptInterface
    fun serverOpen() {
        main.post { if (trusted()) frame.serverOpen() }
    }

    @JavascriptInterface
    fun saveFile(
        name: String?,
        json: String?,
    ) {
        val content = json ?: return
        main.post { if (trusted()) save(name, content) }
    }

    @JavascriptInterface
    fun copyKeep(json: String?) {
        val text = json ?: return
        main.post { if (trusted() && copy.inApp()) copy.store.keep(text) }
    }

    /** Only the check is on the main thread: a large copy is read while this bridge thread waits. */
    @JavascriptInterface
    fun copyRead(): String {
        val allowed = ask { if (copy.inApp()) "yes" else "" }.isNotEmpty()
        return if (allowed) copy.store.read() else ""
    }

    @JavascriptInterface
    fun listen(language: String?) {
        main.post { if (trusted()) speech(language) }
    }

    @JavascriptInterface
    fun camera(): String = ask { if (hasCamera()) "yes" else "" }

    @JavascriptInterface
    fun restStop() {
        main.post { if (trusted()) rest.stop() }
    }
}
