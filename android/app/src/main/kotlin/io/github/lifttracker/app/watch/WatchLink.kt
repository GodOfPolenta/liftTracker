// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.watch

import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import io.github.lifttracker.app.treadmill.blePermissions
import io.github.lifttracker.core.testlog.TestLog
import io.github.lifttracker.core.watch.WatchLive
import io.github.lifttracker.core.watch.WatchOpening
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.put
import java.util.Locale

private const val KEY_ENABLED = "enabled"
private const val KEY_WATCH = "watch_id"
private const val KEY_OPENED = "opened_workout"
private const val RECEIVE_WAKE_MS = 10_000L

enum class WatchLinkState {
    /** Off, or no workout in progress. */
    OFF,
    SEARCHING,
    CONNECTED,
    NO_PERMISSION,
    BLUETOOTH_OFF,
}

/** The heart rate the watch sent last; [atElapsedMs] is when it arrived, on `elapsedRealtime`. */
data class LiveHeart(
    val bpm: Int,
    val atElapsedMs: Long,
)

/** The latest snapshot of the page. [version] changes on every publish, also of the same text. */
data class Published(
    val version: Long,
    val json: String,
    val running: Boolean,
)

/**
 * The phone's side of the workout on the watch (`docs/watch-protocol.md`): the option, the latest snapshot
 * and the state of the link, which [WatchLinkService] keeps. It carries messages and keeps no copy of them.
 * Use it from the main thread.
 */
class WatchLink(
    context: Context,
    private val testLog: () -> TestLog? = { null },
    /** Sees every message but the live one, with or without a page. */
    private val onMessage: (String) -> Unit = {},
    /** Opens the watch app, for a workout that has just started. */
    private val openWatch: () -> Unit = {},
) {
    private val context = context.applicationContext
    private val prefs = this.context.getSharedPreferences("lifttracker_watch", Context.MODE_PRIVATE)
    private val wakeLock =
        this.context
            .getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "liftTracker:watch")
            .apply { setReferenceCounted(false) }

    private val _enabled = MutableStateFlow(prefs.getBoolean(KEY_ENABLED, false))
    val enabled: StateFlow<Boolean> = _enabled.asStateFlow()

    private val _state = MutableStateFlow(WatchLinkState.OFF)
    val state: StateFlow<WatchLinkState> = _state.asStateFlow()

    private val _published = MutableStateFlow<Published?>(null)
    val published: StateFlow<Published?> = _published.asStateFlow()

    private val _live = MutableStateFlow<LiveHeart?>(null)

    /** The live value of the connected watch, or null. It may be old: check [LiveHeart.atElapsedMs]. */
    val live: StateFlow<LiveHeart?> = _live.asStateFlow()

    /** Version of the last snapshot written to the watch. */
    val written = MutableStateFlow(0L)

    private var version = 0L

    /** Set by the service while it runs. */
    var serviceRunning = false

    /** Hands a message of the watch to the page; null without a page. */
    var page: ((String) -> Unit)? = null

    val isConnected: Boolean get() = _state.value == WatchLinkState.CONNECTED

    var rememberedWatch: String?
        get() = prefs.getString(KEY_WATCH, null)
        set(value) = prefs.edit { putString(KEY_WATCH, value) }

    fun publish(snapshot: String) {
        val running = workoutRunning(snapshot) ?: return
        testLog()?.event("snapshot") { put("json", snapshot) }
        _published.value = Published(++version, snapshot, running)
        ensureService()
        openOnWatch(snapshot)
    }

    private fun openOnWatch(snapshot: String) {
        val workout = workoutId(snapshot)
        if (!WatchOpening.shouldAsk(_enabled.value, workout, prefs.getString(KEY_OPENED, null))) return
        prefs.edit { putString(KEY_OPENED, workout) }
        openWatch()
    }

    /** There is no page any more that the snapshot would belong to. */
    fun forgetSnapshot() {
        _published.value = null
    }

    fun setEnabled(on: Boolean) {
        prefs.edit {
            putBoolean(KEY_ENABLED, on)
            if (!on) remove(KEY_WATCH)
        }
        _enabled.value = on
        if (on) ensureService() else report(WatchLinkState.OFF)
        refresh()
    }

    /**
     * Starts the service when it is wanted. Android refuses that from the background: the next publish, or the
     * activity coming to the foreground, tries again.
     */
    fun ensureService() {
        val wanted = _enabled.value && _published.value?.running == true
        if (serviceRunning || !wanted || blocked() != null) return
        try {
            ContextCompat.startForegroundService(context, Intent(context, WatchLinkService::class.java))
        } catch (_: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException, Android 12 and later.
        }
    }

    /** Why the link cannot work now, or null. */
    fun blocked(): WatchLinkState? {
        val missing =
            blePermissions().any {
                ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED
            }
        val adapter = context.getSystemService(BluetoothManager::class.java).adapter
        return when {
            missing -> WatchLinkState.NO_PERMISSION
            adapter?.isEnabled != true -> WatchLinkState.BLUETOOTH_OFF
            else -> null
        }
    }

    /** Brings the shown state up to date while the service is not running. */
    fun refresh() {
        if (!serviceRunning) {
            report(if (_enabled.value) blocked() ?: WatchLinkState.OFF else WatchLinkState.OFF)
        }
    }

    fun report(state: WatchLinkState) {
        if (state != _state.value) testLog()?.event("link") { put("state", state.name.lowercase(Locale.ROOT)) }
        _state.value = state
    }

    /** The watch has confirmed the snapshot of [version]. */
    fun confirmWritten(version: Long) {
        written.value = version
        testLog()?.event("written") { put("version", version) }
    }

    /** The connection is gone, and its live value with it. */
    fun clearLive() {
        _live.value = null
    }

    /**
     * A message from the watch. The live value stays here; the others are for the page, and without one they are
     * dropped: the watch sends them again.
     */
    fun receive(message: String) {
        testLog()?.event("message") { put("json", message) }
        val reading = WatchLive.parse(message)
        if (reading != null) {
            _live.value = LiveHeart(reading.bpm, SystemClock.elapsedRealtime())
            return
        }
        onMessage(message)
        val deliver = page ?: return
        // Time for the page to store it, with the screen off too.
        wakeLock.acquire(RECEIVE_WAKE_MS)
        deliver(message)
    }
}
