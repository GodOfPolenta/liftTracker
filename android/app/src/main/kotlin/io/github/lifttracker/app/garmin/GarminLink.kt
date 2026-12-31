// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

import android.content.Context
import android.content.Intent
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import io.github.lifttracker.app.treadmill.PrefsKeyValues
import io.github.lifttracker.app.watch.WatchLink
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val KEY_ENABLED = "enabled"
private const val ANSWER_WAKE_MS = 10_000L
private const val REOPEN_MS = 5_000L

/** What the settings row shows. */
sealed interface GarminState {
    data object Off : GarminState

    data object Waiting : GarminState

    /** A watch asks to connect and shows [code]. */
    data class Asking(
        val code: String,
    ) : GarminState

    data object Connected : GarminState

    /** The port of `docs/garmin.md` is not free; it is tried again. */
    data object PortTaken : GarminState
}

/**
 * The phone's side of the workout on a Garmin watch (`docs/garmin.md`): the option and, while it is on, the
 * server the watch asks. Snapshot and messages are those of [watch], the link to the other watches. Use it from
 * the main thread.
 */
class GarminLink(
    context: Context,
    private val watch: WatchLink,
) {
    private val context = context.applicationContext
    private val prefs = this.context.getSharedPreferences("lifttracker_garmin", Context.MODE_PRIVATE)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    // A service in the foreground does not keep the processor awake: with the screen off it could sleep between
    // the request and the answer. Held for one exchange only, never between them.
    private val wakeLock =
        this.context
            .getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "liftTracker:garmin")
            .apply { setReferenceCounted(false) }

    private val gate =
        GarminGate(
            values = PrefsKeyValues(prefs),
            elapsedMs = SystemClock::elapsedRealtime,
            nowMs = System::currentTimeMillis,
            snapshot = { watch.published.value?.json },
            routines = { watch.routines.value?.json },
            receive = watch::receive,
        )

    private val _enabled = MutableStateFlow(prefs.getBoolean(KEY_ENABLED, false))
    val enabled: StateFlow<Boolean> = _enabled.asStateFlow()

    private val _state = MutableStateFlow<GarminState>(GarminState.Off)
    val state: StateFlow<GarminState> = _state.asStateFlow()

    private var serving: Job? = null
    private var expiry: Job? = null
    private var portTaken = false

    /** Set by the service while it runs. */
    var serviceRunning = false

    init {
        if (_enabled.value) listen()
        // The service starts with the process; if Android refused then, a publish of the page tries again.
        scope.launch { watch.published.collect { ensureService() } }
    }

    fun setEnabled(on: Boolean) {
        prefs.edit { putBoolean(KEY_ENABLED, on) }
        _enabled.value = on
        if (on) {
            listen()
            ensureService()
        } else {
            serving?.cancel()
            portTaken = false
            gate.forget()
            refresh()
        }
    }

    fun allow(code: String) {
        gate.allow(code)
        refresh()
    }

    fun refuse(code: String) {
        gate.refuse(code)
        refresh()
    }

    /**
     * Starts the service, wanted as long as the option is on, with or without a workout. Android refuses that from
     * the background: the next publish, or the activity coming to the foreground, tries again.
     */
    fun ensureService() {
        if (serviceRunning || !_enabled.value) return
        try {
            ContextCompat.startForegroundService(context, Intent(context, GarminLinkService::class.java))
        } catch (_: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException, Android 12 and later.
        }
    }

    /** Brings the shown state up to date, and again when it will change by itself. */
    fun refresh() {
        val asking = gate.asking
        _state.value =
            when {
                !_enabled.value -> GarminState.Off
                portTaken -> GarminState.PortTaken
                asking != null -> GarminState.Asking(asking)
                gate.connected -> GarminState.Connected
                else -> GarminState.Waiting
            }
        expiry?.cancel()
        val next = gate.msUntilChange() ?: return
        expiry =
            scope.launch {
                delay(next)
                refresh()
            }
    }

    private fun listen() {
        val before = serving
        serving =
            scope.launch {
                // The port is free only once the server before has closed.
                before?.cancelAndJoin()
                while (true) {
                    val server = GarminServer.open()
                    portTaken = server == null
                    refresh()
                    if (server != null) {
                        try {
                            server.serve { request ->
                                wakeLock.acquire(ANSWER_WAKE_MS)
                                withContext(Dispatchers.Main) { gate.answer(request).also { refresh() } }
                            }
                        } finally {
                            server.close()
                        }
                    }
                    delay(REOPEN_MS)
                }
            }
        refresh()
    }
}
