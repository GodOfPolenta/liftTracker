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
import io.github.lifttracker.app.treadmill.RecordedDistance
import io.github.lifttracker.app.treadmill.blePermissions
import io.github.lifttracker.core.testlog.TestLog
import io.github.lifttracker.core.watch.WatchCardio
import io.github.lifttracker.core.watch.WatchLive
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.put
import java.util.Locale

private const val KEY_ENABLED = "enabled"
private const val KEY_WATCH = "watch_id"
private const val RECEIVE_WAKE_MS = 10_000L

enum class WatchLinkState {
    /** Off, or no workout in progress and no search for the watch. */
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

/** The latest routines of the page, as [Published]. */
data class Routines(
    val version: Long,
    val json: String,
)

/**
 * The phone's side of the workout on the watch (`docs/watch-protocol.md`): the option, the latest snapshot and
 * routines, and the link with its state. There is one connection, wanted by [WatchLinkService] during a
 * workout or by the app on the screen without one ([linkWanted]). It carries messages and keeps no copy of
 * them. Use it from the main thread.
 */
@Suppress("TooManyFunctions")
class WatchLink(
    context: Context,
    private val testLog: () -> TestLog? = { null },
    /** Sees every message but the live one, with or without a page. */
    private val onMessage: (String) -> Unit = {},
    /** Sees every snapshot while the option is on, to open the watch app when a workout starts. */
    private val openWatch: (String) -> Unit = {},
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

    private val _routines = MutableStateFlow<Routines?>(null)
    val routines: StateFlow<Routines?> = _routines.asStateFlow()

    private val _live = MutableStateFlow<LiveHeart?>(null)

    /** The live value of the connected watch, or null. It may be old: check [LiveHeart.atElapsedMs]. */
    val live: StateFlow<LiveHeart?> = _live.asStateFlow()

    /** Version of the last snapshot written to the watch. */
    val written = MutableStateFlow(0L)

    private var version = 0L

    /** The snapshot as the page published it, and the distance that goes into it while a set is recorded. */
    private var pageSnapshot: String? = null
    private var distance: RecordedDistance? = null

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var connection: Job? = null
    private var runner: WatchConnection? = null
    private var expiry: Job? = null

    /** Set by [WatchConnection] between finding the watch and being connected to it. */
    var connecting = false

    private var serviceRunning = false
    private var serviceStarting = false

    /** When the app came to the front, on `elapsedRealtime`; null while it is not on the screen. */
    private var frontSince: Long? = null

    /** Hands a message of the watch to the page; null without a page. */
    var page: ((String) -> Unit)? = null

    /** Connected during a workout: a link without one has nothing of the workout on the watch. */
    val isConnected: Boolean get() = serviceRunning && _state.value == WatchLinkState.CONNECTED

    var rememberedWatch: String?
        get() = prefs.getString(KEY_WATCH, null)
        set(value) = prefs.edit { putString(KEY_WATCH, value) }

    fun publish(snapshot: String) {
        val running = workoutRunning(snapshot) ?: return
        testLog()?.event("snapshot") { put("json", snapshot) }
        pageSnapshot = snapshot
        _published.value = Published(++version, withDistance(snapshot), running)
        ensureService()
        if (_enabled.value) openWatch(snapshot)
    }

    /**
     * The metres covered for the set being recorded, or null. It goes out as a new version of the latest
     * snapshot, only when that changes it; without a distance nothing is sent, the next snapshot of the page
     * has none.
     */
    fun tellDistance(recorded: RecordedDistance?) {
        distance = recorded
        if (recorded == null) return
        val last = _published.value ?: return
        val json = withDistance(pageSnapshot ?: return)
        if (json != last.json) _published.value = Published(++version, json, last.running)
    }

    private fun withDistance(snapshot: String): String {
        val recorded = distance ?: return snapshot
        return WatchCardio.withDistance(snapshot, recorded.ref.workoutId, recorded.ref.setId, recorded.metres)
    }

    fun publishRoutines(message: String) {
        val count = routineCount(message) ?: return
        testLog()?.event("routines") { put("count", count) }
        _routines.value = Routines(++version, message)
    }

    /** There is no page any more that the snapshot would belong to. */
    fun forgetSnapshot() {
        pageSnapshot = null
        _published.value = null
        _routines.value = null
        refresh()
    }

    fun setEnabled(on: Boolean) {
        prefs.edit {
            putBoolean(KEY_ENABLED, on)
            if (!on) remove(KEY_WATCH)
        }
        _enabled.value = on
        // Just turned on: the search without a workout has its whole time again.
        if (on && frontSince != null) frontSince = SystemClock.elapsedRealtime()
        ensureService()
    }

    /** The activity is started. */
    fun screenOn() {
        if (frontSince != null) return
        frontSince = SystemClock.elapsedRealtime()
        refresh()
    }

    /** The activity is stopped: a link without a workout ends. */
    fun screenOff() {
        frontSince = null
        refresh()
    }

    /**
     * Starts the service when it is wanted, then brings the link up to date. Android refuses the start from the
     * background: the next publish, or the activity coming to the foreground, tries again.
     */
    fun ensureService() {
        startService()
        // After the start: a running connection must pass to the service, not be dropped.
        refresh()
    }

    private fun startService() {
        val wanted = _enabled.value && _published.value?.running == true
        if (serviceRunning || !wanted || blocked() != null) return
        try {
            ContextCompat.startForegroundService(context, Intent(context, WatchLinkService::class.java))
            serviceStarting = true
        } catch (_: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException, Android 12 and later.
        }
    }

    /** The service takes over the connection that runs, or one is made. */
    fun serviceStarted() {
        serviceStarting = false
        if (!serviceRunning) {
            serviceRunning = true
            runner?.searchAnew()
        }
        refresh()
    }

    /** The connection goes on only if the app on the screen wants it. */
    fun serviceStopped() {
        serviceStarting = false
        serviceRunning = false
        refresh()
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

    /** Makes or ends the connection as it is wanted now, and brings the shown state up to date without one. */
    fun refresh() {
        val since = frontSince?.let { SystemClock.elapsedRealtime() - it }
        val wanted =
            linkWanted(
                LinkNeeds(
                    enabled = _enabled.value,
                    service = serviceRunning || serviceStarting,
                    sinceFrontMs = since,
                    workout = _published.value?.running,
                    blocked = blocked() != null,
                    connected = _state.value == WatchLinkState.CONNECTED,
                    connecting = connecting,
                ),
            )
        expiry?.cancel()
        if (wanted) {
            if (connection?.isActive != true) connect()
            // The search without a workout ends by itself.
            if (since != null && since < FRONT_SEARCH_MS) {
                expiry =
                    scope.launch {
                        delay(FRONT_SEARCH_MS - since)
                        refresh()
                    }
            }
        } else {
            connection?.cancel()
            runner = null
            report(if (_enabled.value) blocked() ?: WatchLinkState.OFF else WatchLinkState.OFF)
        }
    }

    private fun connect() {
        val before = connection
        val next = WatchConnection(this)
        runner = next
        connection =
            scope.launch {
                // The one before has to release the watch first: never two connections.
                withContext(NonCancellable) { before?.join() }
                ensureActive()
                next.run()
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
